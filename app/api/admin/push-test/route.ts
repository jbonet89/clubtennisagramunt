import type { NextRequest } from "next/server";
import webPush from "web-push";
import { body, getLocale, json, sameOrigin } from "@/lib/api";
import { getMemberSession } from "@/lib/member-server";
import { canSendPushTest, createPushDatabase, pushEndpoint, webPushConfig } from "@/lib/web-push-server";
import { pushCopy } from "@/messages/push";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  const { supabase, profile } = await getMemberSession();
  if (!profile || !await canSendPushTest(supabase, profile)) return json({ error: "forbidden" }, 403);
  const input = await body(request).catch(() => null);
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "invalid" }, 400);
  }
  const config = webPushConfig();
  if (!config) return json({ error: "unconfigured" }, 503);

  const db = createPushDatabase(config);
  const attempt = await db.rpc("claim_web_push_test", { p_sender: profile.id });
  if (attempt.error) return json({ error: "error" }, 503);
  if (!attempt.data) return json({ error: "cooldown" }, 429);

  const recipient = await db.rpc("web_push_recipient", { p_email: email });
  if (recipient.error) return json({ error: "error" }, 503);
  if (!recipient.data) return json({ error: "notFound" }, 404);
  const { data: { user }, error: authError } = await db.auth.admin.getUserById(recipient.data);
  if (authError && authError.status !== 404) return json({ error: "error" }, 503);
  if (!user?.email_confirmed_at || user.email?.toLowerCase() !== email) {
    return json({ error: "notFound" }, 404);
  }

  const origin = new URL(request.headers.get("origin")!).origin;
  const target = { origin, user_id: recipient.data, vapid_key: config.vapidDetails.publicKey };
  const { data: devices, error } = await db.from("web_push_subscriptions")
    .select("endpoint,p256dh,auth,locale").match(target);
  if (error) return json({ error: "error" }, 503);
  if (!devices.length) return json({ error: "noDevices" }, 409);

  const results = await Promise.all(devices.map(async (device) => {
    const endpoint = pushEndpoint(device.endpoint);
    if (!endpoint) return "failed";
    const locale = getLocale(device.locale);
    const { testTitle, testBody } = pushCopy[locale];
    try {
      await webPush.sendNotification(
        { endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({ title: testTitle, body: testBody, url: `/${locale}/socis` }),
        { vapidDetails: config.vapidDetails, TTL: 300, timeout: 5000 },
      );
      return "accepted";
    } catch (failure) {
      if (failure instanceof webPush.WebPushError && [404, 410].includes(failure.statusCode)) {
        const removed = await db.from("web_push_subscriptions").delete().match({
          ...target, endpoint, p256dh: device.p256dh, auth: device.auth,
        });
        return removed.error ? "failed" : "expired";
      }
      return "failed";
    }
  }));

  const accepted = results.filter((result) => result === "accepted").length;
  const expired = results.filter((result) => result === "expired").length;
  const failed = results.length - accepted - expired;
  if (!accepted) return json({ error: failed ? "delivery" : "noDevices" }, failed ? 502 : 409);
  return json({ accepted, expired, failed });
}
