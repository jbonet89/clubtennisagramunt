import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const member = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const origin = "https://club.example";
const endpoint = "https://fcm.googleapis.com/fcm/send/sample";
const migration = new URL("../../supabase/migrations/20261129183438_web_push_notifications.sql", import.meta.url);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table public.profiles (id uuid primary key, email text not null);
    grant select on public.profiles to service_role;
  `);
  await db.query("insert into public.profiles values ($1, 'Member@example.com'), ($2, 'other@example.com')", [member, other]);
  await db.exec(readFileSync(migration, "utf8"));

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
  console.log("Web Push SQL: private subscriptions, exact recipients, cooldown, device ownership and account deletion passed.");
} finally {
  await db.close();
}
