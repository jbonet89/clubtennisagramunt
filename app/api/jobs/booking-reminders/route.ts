import { randomUUID, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import webPush from "web-push";
import { getLocale, json } from "@/lib/api";
import { CLUB_ZONE, formatCourtName } from "@/lib/bookings";
import { pushEndpoint, webPushConfig } from "@/lib/web-push-server";
import { accountCopy } from "@/messages/account";
import { getSupabaseConfig } from "@/utils/supabase/config";

type Delivery = {
  id: string;
  booking_id: string;
  starts_at: string;
  court_name: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  locale: string;
};

function isAuthorized(request: Request) {
  const secret = process.env.BOOKING_REMINDER_CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) return json({ error: "forbidden" }, 403);
  const config = webPushConfig();
  if (!config) return json({ error: "unconfigured" }, 503);

  const { url, key } = getSupabaseConfig();
  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const origin = new URL(request.url).origin;
  const claim = randomUUID();
  const { data, error } = await supabase.rpc("claim_booking_push_reminders", {
    p_token: config.databaseToken,
    p_origin: origin,
    p_vapid_key: config.vapidDetails.publicKey,
    p_claim: claim,
  });
  if (error) {
    console.error("Could not claim booking push reminders", error.code);
    return json({ error: "claim" }, 503);
  }

  const devices = data as Delivery[];
  const completed = await Promise.all(devices.map(async (device) => {
    const endpoint = pushEndpoint(device.endpoint);
    const start = new Date(device.starts_at);
    const ttl = Math.ceil((start.getTime() - Date.now()) / 1000);
    if (!endpoint || ttl <= 0) return device.id;

    const locale = getLocale(device.locale);
    const time = start.toLocaleTimeString(locale, {
      hour: "2-digit", minute: "2-digit", timeZone: CLUB_ZONE,
    });
    try {
      await webPush.sendNotification(
        { endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({
          title: "Club Tennis Agramunt",
          body: accountCopy[locale].reminderNotice(formatCourtName(device.court_name, locale), time),
          url: `/${locale}/socis?section=bookings#booking-${device.booking_id}`,
        }),
        { vapidDetails: config.vapidDetails, TTL: ttl, timeout: 5000 },
      );
      return device.id;
    } catch (error) {
      const code = error instanceof webPush.WebPushError ? error.statusCode : undefined;
      return code === 404 || code === 410 ? device.id : null;
    }
  }));
  const ids = completed.filter((id) => id !== null);
  if (ids.length) {
    const { error } = await supabase.rpc("complete_booking_push_reminders", {
      p_token: config.databaseToken, p_claim: claim, p_ids: ids,
    });
    if (error) {
      console.error("Could not complete booking push reminders", error.code);
      return json({ error: "complete" }, 503);
    }
  }
  const retrying = devices.length - ids.length;
  if (retrying) console.error("Booking push reminders pending retry", { retrying });
  return json({ completed: ids.length, retrying });
}
