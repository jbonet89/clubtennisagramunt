import { NextResponse, type NextRequest } from "next/server";
import { routing, type Locale } from "@/i18n/routing";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}
export function getLocale(value: unknown): Locale {
  return routing.locales.includes(value as Locale) ? (value as Locale) : "ca";
}
export function sameOrigin(request: NextRequest) {
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    return (
      origin.host === request.headers.get("host") &&
      origin.protocol ===
        `${request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "")}:`
    );
  } catch {
    return false;
  }
}
export async function body(
  request: NextRequest,
): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (raw.length > 8000) throw new Error("Invalid body");
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Invalid body");
  return data as Record<string, unknown>;
}
export function databaseError(error: { code?: string; message?: string }) {
  const bookingError = {
    bookingMembership: "bookingMembership", bookingFriend: "bookingFriend",
    bookingConsent: "bookingConsent", bookingQuota: "bookingQuota",
    BOOKING_QUOTA_CONFLICT: "bookingQuota", BOOKING_PARTICIPANT: "bookingParticipant",
    BOOKING_ADULT: "bookingAdult", BOOKING_IDENTIFY_MEMBER: "bookingIdentifyMember",
  } as const;
  if (error.message && Object.hasOwn(bookingError, error.message))
    return json({ error: bookingError[error.message as keyof typeof bookingError] }, error.message === "BOOKING_QUOTA_CONFLICT" ? 409 : 403);
  if (error.message === "INVALID_TARIFF")
    return json({ error: "invalidTariff" }, 400);
  if (error.message === "CONFIRMED_ACCOUNT_REQUIRED")
    return json({ error: "confirmedAccount" }, 400);
  if (error.code === "23P01" || error.code === "40P01")
    return json({ error: "conflict" }, 409);
  if (error.code === "42501") return json({ error: "forbidden" }, 403);
  if (
    error.code === "22023" ||
    error.code?.startsWith("23") ||
    error.code === "22P02"
  )
    return json({ error: "invalidData" }, 400);
  return json({ error: "error" }, 503);
}
