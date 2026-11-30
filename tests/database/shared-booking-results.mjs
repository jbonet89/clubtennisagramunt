import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const db = new PGlite({ extensions: { btree_gist } });
const migrations = "supabase/migrations";
const ids = {
  sample: "10000000-0000-4000-8000-000000000001",
  admin: "10000000-0000-4000-8000-000000000002",
  other: "10000000-0000-4000-8000-000000000003",
  nonPlayerAdmin: "10000000-0000-4000-8000-000000000004",
};
const member = (key) => ({ kind: "member", member_id: ids[key], name: key });
const guest = (name) => ({ kind: "guest", name });

async function migrate(suffix) {
  const file = readdirSync(migrations).find((name) => name.endsWith(suffix + ".sql"));
  assert.ok(file, suffix);
  const sql = readFileSync(migrations + "/" + file, "utf8");
  // PGlite has no pg_cron extension. Exercise the scheduled SQL function directly.
  await db.exec(sql.replace(/\ncreate extension if not exists pg_cron;\nselect cron\.schedule\([^\n]+\);/, ""));
}

async function signIn(key) {
  await db.exec("reset role");
  await db.query("select set_config('test.uid', $1, false)", [ids[key]]);
  await db.exec("set role authenticated");
}

async function addBooking({ participants, format = "singles", daysAgo, status = "confirmed" }) {
  const { rows: [booking] } = await db.query(`
    insert into public.bookings (court_id,user_id,players,start_time,end_time,status,match_format,participants)
    select id, $1, 'Sample vs Admin', date_trunc('hour', now()) - make_interval(days => $2),
           date_trunc('hour', now()) - make_interval(days => $2) + interval '1 hour', $3, $4, $5
    from public.courts order by id limit 1 returning id
  `, [ids.sample, daysAgo, status, format, JSON.stringify(participants)]);
  return booking.id;
}

const lookup = (bookingId) => db.query("select id from public.my_member_bookings() where id = $1", [bookingId]);
const read = (bookingId) => db.query("select * from public.member_results where booking_id = $1", [bookingId]);
const token = "T".repeat(43);
const origin = "https://club.example";
const vapidKey = "V".repeat(87);
const devices = (bookingId, version, credential = token) => db.query(
  "select endpoint from public.member_result_push_devices($1,$2,$3,$4,$5) order by endpoint",
  [credential, bookingId, version, origin, vapidKey],
);
async function record(bookingId, sets, version = null, partner = null) {
  const { rows: [result] } = await db.query(
    "select *, updated_at::text as version from public.record_member_result($1,$2,$3,$4)",
    [bookingId, sets === null ? null : JSON.stringify(sets), partner, version],
  );
  return result;
}

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema extensions;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table public.admin_sections (id text primary key);
  `);
  await migrate("cta_members_and_bookings");
  await migrate("member_activity");
  await migrate("validate_member_results");
  await migrate("booking_participants");
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, key + "@example.test"]);
    await db.query("update public.profiles set member_active = true, role = $2 where id = $1",
      [id, key.toLowerCase().includes("admin") ? "admin" : "member"]);
  }
  const shared = await addBooking({ participants: [member("sample"), member("admin")], daysAgo: 1 });
  const invitedMember = await addBooking({ participants: [member("sample"), member("other")], daysAgo: 2 });
  const legacy = await addBooking({ participants: [], format: null, daysAgo: 3 });
  const guests = await addBooking({ participants: [member("sample"), guest("admin")], daysAgo: 4 });
  const doubles = await addBooking({
    participants: [member("sample"), member("admin"), member("other"), guest("Berta")],
    format: "doubles", daysAgo: 5,
  });
  const upcoming = await addBooking({ participants: [member("sample"), member("admin")], daysAgo: -1 });
  const cancelled = await addBooking({ participants: [member("sample"), member("admin")], daysAgo: 6, status: "cancelled" });
  const expired = await addBooking({ participants: [member("sample"), member("other")], daysAgo: 7 });
  const oldProposal = await addBooking({ participants: [member("sample"), member("other")], daysAgo: 8 });
  for (const id of [legacy, invitedMember, oldProposal]) {
    await db.query("insert into public.member_results (booking_id, user_id, sets) values ($1, $2, '[[6,2]]')", [id, ids.sample]);
  }
  await db.query("update public.member_results set updated_at = now() - interval '25 hours' where booking_id = $1", [oldProposal]);
  await migrate("shared_booking_results");
  await migrate("web_push_notifications");
  await migrate("scope_web_push_backend");
  await migrate("match_result_confirmation");
  assert.ok((await read(oldProposal)).rows[0].confirmed_at);
  await db.query("insert into private.web_push_backend_keys values (sha256(convert_to($1, 'UTF8')))", [token]);
  for (const [key, id] of Object.entries(ids)) {
    await db.query(`
      insert into public.web_push_subscriptions (origin, endpoint, user_id, vapid_key, p256dh, auth, locale)
      values ($1, $2, $3, $4, repeat('K', 87), repeat('A', 22), 'ca')
    `, [origin, key, id, vapidKey]);
  }

  await signIn("admin");
  assert.equal((await lookup(shared)).rows.length, 1);
  assert.equal((await lookup(upcoming)).rows.length, 1);
  assert.equal((await lookup(guests)).rows.length, 0);
  assert.equal((await lookup(legacy)).rows.length, 0);
  assert.equal((await read(invitedMember)).rows.length, 0);
  await assert.rejects(record(upcoming, [[6, 3]]), { code: "42501" });
  await assert.rejects(record(cancelled, [[6, 3]]), { code: "42501" });
  const proposed = await record(shared, [[6, 3]]);
  assert.equal(proposed.user_id, ids.admin);
  assert.equal(proposed.confirmed_at, null);
  assert.equal(+new Date(proposed.confirmation_due_at) - +new Date(proposed.updated_at), 86400000);
  assert.deepEqual((await devices(shared, proposed.version)).rows, [{ endpoint: "sample" }]);
  assert.equal((await devices(shared, proposed.version, "X".repeat(43))).rows.length, 0);
  await assert.rejects(record(shared, null, proposed.version), { code: "42501" });
  await assert.rejects(record(doubles, [[6, 2]]), { code: "22023" });
  await assert.rejects(record(doubles, [[6, 2]], null, 0), { code: "22023" });
  const doublesProposal = await record(doubles, [[6, 2]], null, 2);
  assert.equal(doublesProposal.partner_index, 2);
  assert.deepEqual((await devices(doubles, doublesProposal.version)).rows, [{ endpoint: "other" }, { endpoint: "sample" }]);

  await signIn("nonPlayerAdmin");
  assert.equal((await db.query("select id from public.bookings where id = $1", [shared])).rows.length, 1);
  assert.equal((await lookup(shared)).rows.length, 0);
  assert.equal((await read(shared)).rows.length, 0);
  await assert.rejects(record(shared, null, proposed.version), { code: "42501" });
  assert.equal((await devices(shared, proposed.version)).rows.length, 0);

  await signIn("other");
  assert.equal((await db.query("select id from public.bookings where id = $1", [invitedMember])).rows.length, 1);
  assert.equal((await read(invitedMember)).rows[0].confirmed_at, null);
  const correctedDoubles = await record(doubles, [[6, 4]], doublesProposal.version, 2);
  assert.equal(correctedDoubles.reviewer_id, ids.admin);
  assert.deepEqual((await devices(doubles, correctedDoubles.version)).rows, [{ endpoint: "admin" }]);

  await signIn("sample");
  await assert.rejects(record(doubles, null, correctedDoubles.version), { code: "42501" });
  await assert.rejects(record(doubles, [[6, 1]], correctedDoubles.version, 2), { code: "42501" });

  await signIn("admin");
  assert.ok((await record(doubles, null, correctedDoubles.version)).confirmed_at);
  const revised = await record(shared, [[7, 5]], proposed.version);
  assert.equal((await devices(shared, proposed.version)).rows.length, 0);
  await signIn("sample");
  assert.equal((await lookup(shared)).rows.length, 1);
  assert.ok((await read(legacy)).rows[0].confirmed_at);
  assert.deepEqual((await read(shared)).rows[0].sets, [[7, 5]]);
  await assert.rejects(record(shared, null, proposed.version), { code: "PT409" });
  await assert.rejects(db.query("update public.member_results set sets = '[[6,0]]' where booking_id = $1", [shared]), { code: "42501" });
  const correction = await record(shared, [[6, 0]], revised.version);
  assert.equal(correction.user_id, ids.sample);
  assert.equal(correction.reviewer_id, ids.admin);
  assert.equal(+new Date(correction.confirmation_due_at) - +new Date(correction.updated_at), 86400000);
  assert.deepEqual((await devices(shared, correction.version)).rows, [{ endpoint: "admin" }]);
  assert.equal((await record(shared, [[6, 0]], correction.version)).version, correction.version);
  await assert.rejects(record(shared, null, correction.version), { code: "42501" });
  assert.ok((await record(guests, [[6, 4]])).confirmed_at);
  const expiring = await record(expired, [[6, 4]]);

  await signIn("admin");
  const confirmed = await record(shared, null, correction.version);
  assert.ok(confirmed.confirmed_at);
  assert.deepEqual(confirmed.sets, [[6, 0]]);
  assert.equal((await devices(shared, correction.version)).rows.length, 0);

  await db.exec("reset role");
  await db.query("update public.member_results set confirmation_due_at = now() - interval '1 second' where booking_id = $1", [expired]);
  await signIn("other");
  await assert.rejects(record(expired, [[6, 1]], expiring.version), { code: "PT409" });
  await assert.rejects(db.query("select private.confirm_expired_member_results()"), { code: "42501" });
  await db.exec("reset role; select private.confirm_expired_member_results()");
  const autoConfirmed = (await read(expired)).rows[0];
  assert.equal(+new Date(autoConfirmed.confirmed_at), +new Date(autoConfirmed.confirmation_due_at));
  assert.deepEqual(autoConfirmed.sets, [[6, 4]]);
  assert.equal((await read(invitedMember)).rows[0].confirmed_at, null);
  await db.exec("select private.confirm_expired_member_results()");
  assert.deepEqual((await read(expired)).rows[0], autoConfirmed);

  await db.query("update public.bookings set participants = participants - 1 where id = $1", [doubles]);
  assert.equal((await read(doubles)).rows[0].partner_index, 1);
  await db.query("update public.bookings set participants = participants - 1 where id = $1", [doubles]);
  assert.equal((await read(doubles)).rows[0].partner_index, 0);

  await signIn("admin");
  assert.ok((await read(shared)).rows[0].confirmed_at);
  await assert.rejects(record(shared, [[6, 0]], confirmed.version), { code: "42501" });
  console.log("Shared bookings and results: visibility, legacy and guest scores, doubles, authorization, and versioned approval passed.");
} finally {
  await db.close();
}
