import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const db = new PGlite({ extensions: { btree_gist } });
const profiles = Object.fromEntries(
  ["adult", "kids", "junior", "retired", "supporter", "friend", "legacy", "pending"]
    .map((category, index) => [category, `10000000-0000-4000-8000-00000000000${index + 1}`]),
);
const rates = new URL("../../supabase/migrations/", import.meta.url);
const apply = (file) => db.exec(readFileSync(new URL(file + ".sql", rates), "utf8"));

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create schema extensions;
    grant usage on schema auth,storage to authenticated;
    set search_path = public, extensions;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,created_at timestamptz default now());
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1, '/') $$;
    alter table storage.objects enable row level security;
    create publication supabase_realtime;
  `);
  for (const migration of [
    "20261101124101_cta_members_and_bookings",
    "20261102090000_club_administration",
    "20261102111416_membership_onboarding",
    "20261102140000_booking_participants",
    "20261102155717_unify_member_register",
    "20261127122858_retired_membership",
    "20261130204143_membership_rates",
  ]) await apply(migration);

  const { rows: [{ id: court }] } = await db.query("select id from courts order by name limit 1");
  const [{ season, start }] = (await db.query(`
    select extract(year from (now() at time zone 'Europe/Madrid')::date + 1)::int::text season,
      (((now() at time zone 'Europe/Madrid')::date + 1)::timestamp + interval '9 hours')::text start
  `)).rows;
  const day = start.slice(0, 10);
  for (const [category, id] of Object.entries(profiles)) {
    await db.query("insert into auth.users values ($1,$2,now(),jsonb_build_object('full_name',$3::text))",
      [id, category + "@example.test", "Test " + category]);
    await db.query("update profiles set member_active=true,role='member' where id=$1", [id]);
    if (category !== "legacy") {
      await db.query("update club_members set category=$2,season=$3 where profile_id=$1",
        [id, category === "pending" ? "adult" : category, season]);
      await db.query(`insert into club_dues(member_id,description,amount,due_date,status,season)
        select id,'Quota',35,now()::date,$2,season from club_members where profile_id=$1`,
        [id, category === "pending" ? "pending" : "paid"]);
    }
  }
  await apply("20261130205846_booking_membership_entitlements");
  await apply("20261130210635_retire_legacy_membership_submission");
  const auth = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('test.uid',$1,false)", [id]);
    await db.exec("set role authenticated");
  };
  const permissions = async (date = day) => (await db.query("select my_booking_permission($1::date) as p", [date])).rows[0].p;
  const guest = { kind: "guest", name: "Test Visitor" };
  const person = (category) => ({ kind: "member", member_id: profiles[category] });
  const book = async (hour, participant = guest, companion = null) => (await db.query(`
    select create_participant_booking($1, ($2::date + make_interval(hours => $3)) at time zone 'Europe/Madrid',
      60,'singles',$4::jsonb,$5::uuid) as id`, [court, day, hour, JSON.stringify([participant]), companion])).rows[0].id;

  await auth(profiles.friend);
  assert.equal((await permissions()).reason, "bookingFriend");
  await assert.rejects(book(9), { message: "bookingFriend" });
  await auth(profiles.pending);
  await assert.rejects(book(9), { message: "bookingMembership" });
  await auth(profiles.junior);
  await assert.rejects(book(9), { message: "bookingConsent" });
  await assert.rejects(db.query("select * from private.supporter_bookings"), { code: "42501" });
  await db.exec("reset role");
  await db.query("update club_dues set guardian_consent=true where member_id=(select id from club_members where profile_id=$1)", [profiles.junior]);
  await auth(profiles.junior);
  assert.ok(await book(9));
  await auth(profiles.kids);
  await assert.rejects(book(10), { message: "BOOKING_ADULT" });
  assert.ok(await book(10, guest, profiles.adult));
  assert.ok(await book(11, person("retired")));
  await assert.rejects(book(13, { kind: "guest", name: "  Test   friend" }), { message: "BOOKING_IDENTIFY_MEMBER" });
  await auth(profiles.supporter);
  assert.equal((await permissions()).remaining, 4);
  assert.ok(await book(14));
  assert.ok(await book(15));
  assert.ok(await book(16));
  const consumed = await book(12);
  assert.equal((await permissions()).remaining, 0);
  await assert.rejects(book(13), { message: "bookingQuota" });
  await auth(profiles.adult);
  await assert.rejects(book(13, person("supporter")), { message: "BOOKING_PARTICIPANT" });
  await assert.rejects(book(13, person("friend")), { message: "BOOKING_PARTICIPANT" });
  await auth(profiles.supporter);
  await db.query("select cancel_member_booking($1)", [consumed]);
  assert.equal((await permissions()).remaining, 1);
  await auth(profiles.adult);
  assert.ok(await book(13, person("supporter")));
  await auth(profiles.supporter);
  assert.equal((await permissions()).remaining, 0);
  await auth(profiles.legacy);
  assert.equal((await permissions("2026-12-31")).category, "legacy");
  assert.equal((await permissions("2027-01-01")).reason, "bookingMembership");
  await assert.rejects(db.query(`
    select create_member_booking($1, now() + interval '1 day',60,'Legacy path')`, [court]), { code: "42501" });
  console.log("Booking entitlements SQL: seasonal payment, consent, accompaniment, guest identification, quota and cancellation, and legacy expiry.");
} catch (error) {
  console.error(error.message, error.code ?? "", error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
