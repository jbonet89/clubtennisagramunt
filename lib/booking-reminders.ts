export function bookingReminderTag(userId: string, bookingId: string, startsAt: number) {
  return `cta-booking:${userId}:${bookingId}:${startsAt}`;
}

export function claimBookingReminder(
  storage: Pick<Storage, "getItem" | "setItem">,
  userId: string,
  tag: string,
  startsAt: number,
  now: number,
) {
  if (startsAt <= now) return false;
  const key = "cta-reminders-shown-" + userId;
  const saved: unknown = JSON.parse(storage.getItem(key) ?? "{}");
  const upcoming = Object.fromEntries(
    Object.entries(saved && typeof saved === "object" ? saved : {}).filter(
      ([, expiry]) => typeof expiry === "number" && expiry > now,
    ),
  );
  if (Object.hasOwn(upcoming, tag)) return false;
  upcoming[tag] = startsAt;
  storage.setItem(key, JSON.stringify(upcoming));
  return true;
}
