import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createECDH } from "node:crypto";
import webPush from "web-push";
import { getLocale } from "@/lib/api";
import type { Profile } from "@/lib/bookings";
import { pushCopy } from "@/messages/push";

const testOperator = "jaumebonetmartin@gmail.com";

export async function canSendPushTest(supabase: SupabaseClient, profile: Profile) {
  if (profile.role === "admin" && profile.member_active) return true;
  if (profile.email.toLowerCase() !== testOperator) return false;

  const { data: { user } } = await supabase.auth.getUser();
  return user?.id === profile.id && Boolean(user.email_confirmed_at) &&
    user.email?.toLowerCase() === testOperator;
}

function decodeKey(value: unknown, size: number) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const bytes = Buffer.from(value, "base64url");
  return bytes.length === size && bytes.toString("base64url") === value ? bytes : null;
}

export function webPushConfig() {
  const databaseToken = process.env.WEB_PUSH_DB_TOKEN;
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_SUBJECT;

  if (!decodeKey(databaseToken, 32) || !databaseToken || !publicKey || !privateKey ||
      !subject || !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject)) return null;
  const secret = decodeKey(privateKey, 32);
  if (!secret) return null;

  try {
    const keys = createECDH("prime256v1");
    keys.setPrivateKey(secret);
    if (keys.getPublicKey().toString("base64url") !== publicKey) return null;
  } catch {
    return null;
  }

  return { databaseToken, vapidDetails: { publicKey, privateKey, subject } };
}

export function pushEndpoint(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    const host = url.hostname;
    if (host === "fcm.googleapis.com" || host === "android.googleapis.com" ||
        host === "updates.push.services.mozilla.com" ||
        host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com")) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function pushKeys(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { p256dh, auth } = input as Record<string, unknown>;
  if (decodeKey(p256dh, 65)?.[0] !== 4 || !decodeKey(auth, 16)) return null;
  return { p256dh: p256dh as string, auth: auth as string };
}

export async function notifyMatchResultReviewers(
  supabase: SupabaseClient, origin: string, bookingId: string, version: string,
) {
  const config = webPushConfig();
  if (!config) return;

  const { data: devices, error } = await supabase.rpc("member_result_push_devices", {
    p_token: config.databaseToken,
    p_booking_id: bookingId,
    p_version: version,
    p_origin: origin,
    p_vapid_key: config.vapidDetails.publicKey,
  });
  if (error) {
    console.error("Could not load match result push subscriptions", error.code);
    return;
  }

  const deliveries = await Promise.allSettled(
    (devices as { endpoint: string; p256dh: string; auth: string; locale: string }[]).map(async (device) => {
      const endpoint = pushEndpoint(device.endpoint);
      if (!endpoint) return;
      const locale = getLocale(device.locale);
      const { resultTitle, resultBody } = pushCopy[locale];
      await webPush.sendNotification(
        { endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({
          title: resultTitle,
          body: resultBody,
          url: `/${locale}/socis?section=matches&booking=${bookingId}&revision=${Date.parse(version)}#match-result`,
        }),
        { vapidDetails: config.vapidDetails, TTL: 24 * 60 * 60, timeout: 5000 },
      );
    }),
  );
  const failed = deliveries.filter(delivery => delivery.status === "rejected").length;
  if (failed) console.error("Match result push delivery failed", { failed });
}
