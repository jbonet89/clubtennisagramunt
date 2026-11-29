import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingReminderTag, claimBookingReminder } from "../../lib/booking-reminders.ts";

test("a booking reminder is claimed once per account and start time across page loads", () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  const claim = (account, startsAt, now) =>
    claimBookingReminder(storage, account, bookingReminderTag(account, "booking", startsAt), startsAt, now);

  assert.equal(claim("first", 1000, 100), true);
  assert.equal(claim("first", 1000, 200), false);
  assert.equal(claim("second", 1000, 200), true);
  assert.equal(claim("first", 1500, 300), true);
  assert.equal(claim("first", 1000, 1100), false);
  assert.equal(claim("first", 2000, 1100), true);
  assert.equal(Object.hasOwn(JSON.parse(values.get("cta-reminders-shown-first")), bookingReminderTag("first", "booking", 1000)), false);
});
