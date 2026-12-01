import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const member = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const origin = "https://club.example";
const endpoint = "https://fcm.googleapis.com/fcm/send/sample";
const migration = new URL("../../supabase/migrations/20261129183438_web_push_notifications.sql", import.meta.url);
const backendMigration = new URL("../../supabase/migrations/20261129192015_scope_web_push_backend.sql", import.meta.url);
const reminderMigration = new URL("../../supabase/migrations/20261201101535_booking_push_reminders.sql", import.meta.url);
const participantsMigration = new URL("../../supabase/migrations/20261127220225_shared_booking_results.sql", import.meta.url);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema private;
    grant usage on schema private to authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create table public.profiles (id uuid primary key, email text not null, role text, member_active boolean);
    grant select on public.profiles to service_role;
  `);
  await db.query("insert into public.profiles values ($1, 'Member@example.com', 'member', true), ($2, 'other@example.com', 'admin', true)", [member, other]);
  await db.query("insert into auth.users values ($1, 'Member@example.com', now()), ($2, 'other@example.com', now())", [member, other]);
  await db.exec(readFileSync(migration, "utf8"));
  await db.exec(readFileSync(backendMigration, "utf8"));
  const token = randomBytes(32).toString("base64url");
  await db.query("insert into private.web_push_backend_keys values (decode($1, 'hex'))", [createHash("sha256").update(token).digest("hex")]);

  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query("select * from public.web_push_subscriptions"), { code: "42501" });
    await assert.rejects(db.query("select public.web_push_recipient($1)", ["member@example.com"]), { code: "42501" });
    await assert.rejects(db.query("select public.claim_web_push_test($1)", [member]), { code: "42501" });
    await db.exec("reset role");
  }

  await db.exec("set role service_role");
  const recipient = await db.query("select public.web_push_recipient($1) as id", ["member@example.com"]);
  assert.equal(recipient.rows[0].id, member);
  const missing = await db.query("select public.web_push_recipient($1) as id", ["%@example.com"]);
  assert.equal(missing.rows[0].id, null);

  const claim = (id) => db.query("select public.claim_web_push_test($1) as allowed", [id]);
  const attempts = await Promise.all([claim(member), claim(member), claim(other)]);
  assert.deepEqual(attempts.map(({ rows }) => rows[0].allowed), [true, false, true]);
  await db.query("update public.web_push_test_limits set last_attempt = now() - interval '20 seconds' where user_id = $1", [member]);
  assert.equal((await claim(member)).rows[0].allowed, true);

  const attach = (user, site) => db.query(`
    insert into public.web_push_subscriptions (origin, endpoint, user_id, p256dh, auth, vapid_key, locale)
    values ($1, $2, $3, repeat('a', 87), repeat('a', 22), repeat('b', 87), 'es')
    on conflict (origin, endpoint) do update set user_id = excluded.user_id
  `, [site, endpoint, user]);
  await attach(member, origin);
  await attach(other, origin);
  await attach(member, "https://preview.example");
  const { rows } = await db.query("select user_id from public.web_push_subscriptions where origin = $1", [origin]);
  assert.deepEqual(rows, [{ user_id: other }]);

  await db.exec("reset role");
  await db.query("delete from public.profiles where id = $1", [other]);
  const remaining = await db.query("select origin from public.web_push_subscriptions");
  assert.deepEqual(remaining.rows, [{ origin: "https://preview.example" }]);

  await db.query("insert into public.profiles values ($1, 'other@example.com', 'admin', true)", [other]);
  const signIn = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('test.uid', $1, false)", [id]);
    await db.exec("set role authenticated");
  };
  const device = { origin, endpoint, p256dh: "a".repeat(87), auth: "a".repeat(22), vapid_key: "b".repeat(87), locale: "es" };
  const targets = { origin, email: "member@example.com", vapid_key: device.vapid_key };
  const call = async (action, data, proof = token) => {
    const { rows } = await db.query("select public.web_push_backend($1, $2, $3) as reply", [proof, action, data]);
    return rows[0].reply;
  };
  await signIn(member);
  await assert.rejects(call("enable", device, "x".repeat(43)), { code: "42501" });
  await call("enable", device);
  assert.deepEqual(await call("status", device), { enabled: true });
  await assert.rejects(call("targets", targets), { code: "42501" });
  await signIn(other);
  assert.deepEqual(await call("status", device), { enabled: false });
  assert.equal((await call("targets", targets)).devices[0].endpoint, endpoint);
  assert.deepEqual(await call("targets", targets), { error: "cooldown" });
  await call("expire", { ...targets, ...device });
  await signIn(member);
  assert.deepEqual(await call("status", device), { enabled: false });
  console.log("Web Push SQL: private subscriptions, scoped backend proof, operator permissions, cooldown and device ownership passed.");

  await db.exec("reset role");
  await db.exec(`
    create table public.courts (id int primary key, name text not null);
    create table public.bookings (id uuid primary key default gen_random_uuid(), court_id int, user_id uuid,
      participants jsonb, start_time timestamptz, status text);
    insert into public.courts values (1, 'Pista 1');
  `);
  await db.exec(readFileSync(participantsMigration, "utf8").split(/\r?\n\r?\n/)[0]);
  await db.exec(readFileSync(reminderMigration, "utf8"));
  const setReminder = (minutes, onlyIfUnset = false, enable = null, address = endpoint) => db.query(
    "select public.set_booking_push_preference($1, $2, $3, $4, $5::smallint, $6, $7)",
    [token, origin, address, device.vapid_key, minutes, onlyIfUnset, enable],
  );
  const secondEndpoint = endpoint + "-second";
  await signIn(member);
  await setReminder(60, false, device);
  await setReminder(30, true);
  await signIn(other);
  await setReminder(0); // A member cannot change another member's device.
  await setReminder(30, false, device, secondEndpoint);
  await db.exec("reset role");
  await db.query(`
    insert into public.bookings (court_id, user_id, participants, start_time, status) values
      (1, $1, jsonb_build_array(jsonb_build_object('kind', 'member', 'member_id', $2::uuid)), now() + interval '45 min', 'confirmed'),
      (1, $2, '[]', now() + interval '20 min', 'confirmed'),
      (1, $1, '[]', now() + interval '20 min', 'cancelled'),
      (1, $1, '[]', now() - interval '1 min', 'confirmed')
  `, [member, other]);
  const claimId = "20000000-0000-4000-8000-000000000001";
  const nextClaim = "20000000-0000-4000-8000-000000000002";
  const run = (id, proof = token, site = origin) => db.query(
    "select * from public.claim_booking_push_reminders($1, $2, $3, $4)", [proof, site, device.vapid_key, id],
  );
  await db.exec("set role anon");
  await assert.rejects(run(claimId, "x".repeat(43)), { code: "42501" });
  assert.equal((await run(claimId, token, "https://preview.example")).rows.length, 0);
  const due = (await run(claimId)).rows;
  assert.deepEqual(due.map(row => row.endpoint).sort(), [endpoint, secondEndpoint].sort());
  assert.ok(due.every(row => row.court_name === "Pista 1" && row.locale === "es"));
  assert.equal((await run(nextClaim)).rows.length, 0);
  await db.query("select public.complete_booking_push_reminders($1, $2, $3)", [
    token, claimId, [due.find(row => row.endpoint === endpoint).id],
  ]);
  await db.exec("reset role");
  await db.exec("update booking_jobs.reminder_deliveries set retry_after = now() - interval '1 sec'");
  await db.exec("set role anon");
  assert.deepEqual((await run(nextClaim)).rows.map(row => row.endpoint), [secondEndpoint]);
  await signIn(other);
  await setReminder(0, false, null, secondEndpoint);
  await db.exec("reset role");
  await db.exec("update booking_jobs.reminder_deliveries set retry_after = now() - interval '1 sec'");
  await db.exec("set role anon");
  assert.equal((await run(claimId)).rows.length, 0);
  console.log("Booking push SQL: timing, opt-out, cancellation, origin, ownership, leases and deduplication passed.");
} finally {
  await db.close();
}
