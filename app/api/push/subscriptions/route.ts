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
  if (action !== "status" && action !== "disable" && action !== "enable")
    return json({ error: "invalid" }, 400);
  const keys = action === "enable" ? pushKeys(input.keys) : null;
  if (action === "enable" && !keys) return json({ error: "invalid" }, 400);

  const { data, error } = await supabase.rpc("web_push_backend", {
    p_token: config.databaseToken,
    p_action: action,
    p_data: { origin, endpoint, ...keys, vapid_key: config.vapidDetails.publicKey, locale: getLocale(input.locale) },
  });
  if (error) return json({ error: "error" }, 503);
  return action === "status" ? json({ enabled: Boolean(data?.enabled) }) : json({ ok: true });
}
