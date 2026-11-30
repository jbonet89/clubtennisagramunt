import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const applicant = "10000000-0000-4000-8000-000000000001";
const document = applicant + "/form.pdf";

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema private;
    grant usage on schema private to authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table public.profiles(id uuid primary key, role text, member_active boolean);
    create table public.club_members(category text check (category in ('adult', 'junior')));
    create function private.is_admin() returns boolean language sql as $$ select false $$;
    create schema storage;
    create table storage.buckets(id text, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql as
      $$ select string_to_array($1, '/') $$;
    create publication supabase_realtime;
    insert into public.profiles values ('${applicant}', 'guest', false);
    insert into storage.objects values ('membership-documents', '${document}');
  `);
  for (const migration of [
    "20261102111416_membership_onboarding.sql",
    "20261127122858_retired_membership.sql",
    "20261130204143_membership_rates.sql",
  ]) {
    await db.exec(readFileSync(new URL("../../supabase/migrations/" + migration, import.meta.url), "utf8"));
  }

  await db.exec("set role anon");
  const { rows } = await db.query(
    "select kids_fee_cents, junior_fee_cents, adult_fee_cents, retired_fee_cents, supporter_fee_cents, friend_fee_cents from public.membership_settings",
  );
  assert.deepEqual(Object.values(rows[0]), [1200, 3500, 6500, 3500, 4500, 1500]);
  await assert.rejects(db.query("select iban from public.membership_settings"), { code: "42501" });
  await assert.rejects(db.query("select * from public.membership_applications"), { code: "42501" });

  await db.exec(`reset role; set role authenticated; set test.uid = '${applicant}'`);
  const submit = (category, birthDate) => db.query(
    "select public.submit_membership($1, '600000000', 'transfer', $2, $3::date)",
    [category, document, birthDate],
  );
  await assert.rejects(submit("kids", "1985-06-05"), { message: "INVALID_TARIFF" });
  await assert.rejects(submit("friend", null), { message: "INVALID_TARIFF" });
  await assert.rejects(submit("adult", "infinity"), { message: "INVALID_TARIFF" });

  for (const [age, category, fee] of [
    [11, "kids", 1200], [12, "junior", 3500], [17, "junior", 3500], [18, "adult", 6500],
    [65, "adult", 6500], [66, "retired", 3500], [40, "supporter", 4500], [40, "friend", 1500],
  ]) {
    const birthDate = (await db.query(
      "select (((now() at time zone 'Europe/Madrid')::date - make_interval(years => $1))::date)::text as day",
      [age],
    )).rows[0].day;
    await submit(category, birthDate);
    const saved = await db.query("select category, birth_date::text, fee_cents, season from public.membership_applications");
    assert.deepEqual(saved.rows, [{ category, birth_date: birthDate, fee_cents: fee, season: "2026" }]);
  }
  console.log("Membership rates SQL: public prices, protected private data, age boundaries and saved fees.");
} finally {
  await db.close();
}
