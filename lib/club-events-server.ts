import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import sanitizeHtml from "sanitize-html";
import { getSupabaseConfig } from "@/utils/supabase/config";
import { clubToday, eventUuidPattern, type ClubEvent, type EventSummary } from "./club-events";

export const eventCacheTag = "club-events";

export function anonymousEventClient() {
  const { url, key } = getSupabaseConfig();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function cachedEventClient() {
  const { url, key } = getSupabaseConfig();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 60, tags: [eventCacheTag] } }) },
  });
}

export function cleanEventHtml(text: string) {
  return sanitizeHtml(text, {
    allowedTags: ["p", "br", "h2", "h3", "strong", "b", "em", "i", "s", "u", "blockquote", "ul", "ol", "li", "a"],
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
  });
}

export async function upcomingEvents(): Promise<EventSummary[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return [];
  const { data, error } = await cachedEventClient()
    .from("club_events")
    .select("id,title,subtitle,image_path,start_date,end_date")
    .eq("status", "published")
    .gte("end_date", clubToday())
    .order("start_date")
    .order("id");
  if (error) {
    console.error("Club events could not be loaded", error.code);
    return [];
  }
  return data;
}

export const publicEvent = cache(async (id: string): Promise<ClubEvent | null> => {
  if (!eventUuidPattern.test(id)) return null;
  const { data, error } = await cachedEventClient()
    .from("club_events").select("*").eq("id", id).eq("status", "published").maybeSingle();
  if (error) throw new Error("Club event could not be loaded");
  return data;
});
