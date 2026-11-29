import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createECDH } from "node:crypto";
import type { Profile } from "@/lib/bookings";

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
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const databaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_SUBJECT;

  if (!url || !databaseKey || !publicKey || !privateKey ||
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

  return { url, databaseKey, vapidDetails: { publicKey, privateKey, subject } };
}

export function createPushDatabase(config: NonNullable<ReturnType<typeof webPushConfig>>) {
  return createClient(config.url, config.databaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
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
