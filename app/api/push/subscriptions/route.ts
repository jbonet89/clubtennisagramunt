import type { NextRequest } from "next/server";
import { body, getLocale, json, sameOrigin } from "@/lib/api";
import { getMemberSession } from "@/lib/member-server";
import { createPushDatabase, pushEndpoint, pushKeys, webPushConfig } from "@/lib/web-push-server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  const { profile } = await getMemberSession();
  if (!profile) return json({ error: "forbidden" }, 403);
  const input = await body(request).catch(() => null);
  const endpoint = pushEndpoint(input?.endpoint);
  if (!input || !endpoint) return json({ error: "invalid" }, 400);
  const config = webPushConfig();
  if (!config) return json({ error: "unconfigured" }, 503);

  const origin = new URL(request.headers.get("origin")!).origin;
  const table = createPushDatabase(config).from("web_push_subscriptions");
  const owned = { origin, endpoint, user_id: profile.id };

  if (input.action === "status") {
    const { data, error } = await table.select("endpoint")
      .match({ ...owned, vapid_key: config.vapidDetails.publicKey }).maybeSingle();
    return error ? json({ error: "error" }, 503) : json({ enabled: Boolean(data) });
  }
  if (input.action === "disable") {
    const { error } = await table.delete().match(owned);
    return error ? json({ error: "error" }, 503) : json({ ok: true });
  }
  if (input.action !== "enable") return json({ error: "invalid" }, 400);
  const keys = pushKeys(input.keys);
  if (!keys) return json({ error: "invalid" }, 400);
  const { error } = await table.upsert({
    ...owned,
    ...keys,
    vapid_key: config.vapidDetails.publicKey,
    locale: getLocale(input.locale),
  }, { onConflict: "origin,endpoint" });
  return error ? json({ error: "error" }, 503) : json({ ok: true });
}
