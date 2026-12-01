import type { NextRequest } from "next/server";
import { body, getLocale, json, sameOrigin } from "@/lib/api";
import { getMemberSession } from "@/lib/member-server";
import { pushEndpoint, pushKeys, webPushConfig } from "@/lib/web-push-server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  const { supabase, profile } = await getMemberSession();
  if (!profile) return json({ error: "forbidden" }, 403);
  const input = await body(request).catch(() => null);
  const endpoint = pushEndpoint(input?.endpoint);
  if (!input || !endpoint) return json({ error: "invalid" }, 400);
  const config = webPushConfig();
  if (!config) return json({ error: "unconfigured" }, 503);

  const origin = new URL(request.headers.get("origin")!).origin;
  const action = input.action;
  if (action !== "status" && action !== "disable" && action !== "enable" && action !== "reminder")
    return json({ error: "invalid" }, 400);
  const keys = action === "enable" ? pushKeys(input.keys) : null;
  if (action === "enable" && !keys) return json({ error: "invalid" }, 400);

  if (action === "reminder" || action === "enable") {
    const minutes = input.reminderMinutes ?? 30;
    if (minutes !== 0 && minutes !== 30 && minutes !== 60) return json({ error: "invalid" }, 400);
    const { error } = await supabase.rpc("set_booking_push_preference", {
      p_token: config.databaseToken,
      p_origin: origin,
      p_endpoint: endpoint,
      p_vapid_key: config.vapidDetails.publicKey,
      p_minutes: minutes,
      p_only_if_unset: action === "reminder" && input.onlyIfUnset === true,
      p_enable: action === "enable" ? { ...keys, locale: getLocale(input.locale) } : null,
    });
    return error ? json({ error: "error" }, 503) : json({ ok: true });
  }

  const { data, error } = await supabase.rpc("web_push_backend", {
    p_token: config.databaseToken,
    p_action: action,
    p_data: { origin, endpoint, vapid_key: config.vapidDetails.publicKey },
  });
  if (error) return json({ error: "error" }, 503);
  return action === "status" ? json({ enabled: Boolean(data?.enabled) }) : json({ ok: true });
}
