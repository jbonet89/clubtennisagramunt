import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { databaseError, json, sameOrigin } from "@/lib/api";
import {
  eventPhotoBucket, eventPhotoLimit, eventStatuses, eventUuidPattern, type EventStatus,
} from "@/lib/club-events";
import { cleanEventHtml, eventCacheTag } from "@/lib/club-events-server";
import { getMemberSession } from "@/lib/member-server";

async function eventAdmin() {
  const { supabase, profile } = await getMemberSession();
  if (profile?.role !== "admin" || !profile.member_active) return null;
  const { data } = await supabase.from("admin_sections").select("enabled")
    .eq("id", "esdeveniments").maybeSingle();
  return data?.enabled ? supabase : null;
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function imageFormat(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return ["jpg", "image/jpeg"] as const;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ["png", "image/png"] as const;
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP")
    return ["webp", "image/webp"] as const;
  return null;
}

export async function GET(request: NextRequest) {
  const supabase = await eventAdmin();
  if (!supabase) return json({ error: "forbidden" }, 403);
  const events = supabase.from("club_events");
  const id = request.nextUrl.searchParams.get("id");
  if (id !== null) {
    if (!eventUuidPattern.test(id)) return json({ error: "invalidData" }, 400);
    const { data, error } = await events.select("*").eq("id", id).maybeSingle();
    if (error) return databaseError(error);
    return data ? json({ event: { ...data, body_html: cleanEventHtml(data.body_html) } }) : json({ error: "invalidData" }, 404);
  }
  const { data, error } = await events.select("id,title,status,start_date,end_date")
    .order("start_date", { ascending: false }).order("id");
  return error ? databaseError(error) : json({ events: data });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  const supabase = await eventAdmin();
  if (!supabase) return json({ error: "forbidden" }, 403);
  if (Number(request.headers.get("content-length")) > eventPhotoLimit + 200_000)
    return json({ error: "fileError" }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "invalidData" }, 400);
  }

  const text = (key: string) => String(form.get(key) ?? "").trim();
  const id = text("id");
  const revision = text("revision");
  const title = text("title");
  const subtitle = text("subtitle");
  const status = text("status") as EventStatus;
  const start_date = text("start");
  const end_date = text("end") || start_date;
  const raw = text("description");
  if ((id && (!eventUuidPattern.test(id) || !revision || revision.length > 40)) ||
      !title || title.length > 120 || subtitle.length > 220 || raw.length > 40_000 ||
      !eventStatuses.includes(status) || !isDate(start_date) || !isDate(end_date) || end_date < start_date)
    return json({ error: "invalidData" }, 400);
  const body_html = cleanEventHtml(raw);
  if (body_html.length > 40_000) return json({ error: "invalidData" }, 400);

  let oldPhoto: string | null = null;
  if (id) {
    const { data, error } = await supabase.from("club_events")
      .select("image_path,updated_at").eq("id", id).maybeSingle();
    if (error) return databaseError(error);
    if (!data || data.updated_at !== revision) return json({ error: "conflict" }, 409);
    oldPhoto = data.image_path;
  }

  const file = form.get("photo");
  const newPhoto = file instanceof File && file.size > 0 ? file : null;
  if (status === "published" &&
      ((!newPhoto && !oldPhoto) || !body_html.replace(/<[^>]+>|&nbsp;|\s/gu, "")))
    return json({ error: "incomplete" }, 400);

  const storage = supabase.storage.from(eventPhotoBucket);
  let image_path = oldPhoto;
  if (newPhoto) {
    if (newPhoto.size > eventPhotoLimit) return json({ error: "fileError" }, 400);
    const bytes = Buffer.from(await newPhoto.arrayBuffer());
    const format = imageFormat(bytes);
    if (!format || (newPhoto.type && newPhoto.type !== format[1])) return json({ error: "fileError" }, 400);
    image_path = `${crypto.randomUUID()}.${format[0]}`;
    const { error } = await storage.upload(image_path, bytes, { contentType: format[1], cacheControl: "0" });
    if (error) return json({ error: "fileError" }, 503);
  }

  const row = { title, subtitle, body_html, start_date, end_date, status, image_path, updated_at: new Date().toISOString() };
  const events = supabase.from("club_events");
  try {
    const query = id ? events.update(row).eq("id", id).eq("updated_at", revision) : events.insert(row);
    const { data, error } = await query.select("id").maybeSingle();
    if (error || !data) {
      if (image_path && image_path !== oldPhoto) await storage.remove([image_path]);
      return error ? databaseError(error) : json({ error: "conflict" }, 409);
    }
  } catch {
    if (image_path && image_path !== oldPhoto) await storage.remove([image_path]);
    return json({ error: "error" }, 503);
  }

  if (oldPhoto && oldPhoto !== image_path) await storage.remove([oldPhoto]);
  revalidateTag(eventCacheTag);
  return json({ ok: true }, id ? 200 : 201);
}
