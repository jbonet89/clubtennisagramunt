import type { NextRequest } from "next/server";
import { DateTime } from "luxon";
import { getMemberSession } from "@/lib/member-server";
import { body, databaseError, getLocale, json, sameOrigin } from "@/lib/api";
import { CLUB_ZONE, getWhatsAppMessage, validDay, type Booking, type OccupiedSlot } from "@/lib/bookings";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { supabase, profile } = await getMemberSession();
    if (!profile) return json({ error: "unauthorized" }, 401);
    if (!profile.member_active || !["member", "admin"].includes(profile.role))
      return json({ error: "forbidden" }, 403);
    const day = request.nextUrl.searchParams.get("day") ?? "";
    if (!validDay(day)) return json({ error: "invalidData" }, 400);
    const start = DateTime.fromISO(day, { zone: CLUB_ZONE });
    const [availability, own, permission] = await Promise.all([
      supabase.rpc("get_court_availability", { p_day: day }),
      supabase.rpc("my_member_bookings")
        .select("court_id,start_time,end_time")
        .eq("status", "confirmed")
        .lt("start_time", start.plus({ days: 1 }).toISO()!)
        .gt("end_time", start.toISO()!),
      supabase.rpc("my_booking_permission", { p_day: day }),
    ]);
    if (availability.error) return databaseError(availability.error);
    if (own.error) return databaseError(own.error);
    if (permission.error) return databaseError(permission.error);

    const slotKey = (slot: OccupiedSlot) =>
      `${slot.court_id}/${Date.parse(slot.start_time)}/${Date.parse(slot.end_time)}`;
    const ownSlots = new Set((own.data as OccupiedSlot[]).map(slotKey));
    return json({
      permission: permission.data,
      occupied: (availability.data as OccupiedSlot[]).map((slot) => ({
        ...slot,
        mine: ownSlots.has(slotKey(slot)),
      })),
    });
  } catch {
    return json({ error: "error" }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  try {
    const { supabase, profile } = await getMemberSession();
    if (!profile) return json({ error: "unauthorized" }, 401);
    if (!profile.member_active || !["member", "admin"].includes(profile.role))
      return json({ error: "forbidden" }, 403);
    const input = await body(request);
    const { courtId, startTime, duration, players, matchFormat, participants, companionId } = input;
    if (
      typeof courtId !== "string" ||
      !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(courtId) ||
      typeof startTime !== "string" ||
      !/(Z|[+-]\d\d:\d\d)$/.test(startTime) ||
      !DateTime.fromISO(startTime).isValid ||
      ![60, 90].includes(Number(duration)) ||
      typeof players !== "string" ||
      players.trim().length < 2 ||
      players.length > 410 ||
      /[\x00-\x1f\x7f]/.test(players)
    )
      return json({ error: "invalidData" }, 400);
    if (!["singles","doubles"].includes(String(matchFormat)) || !Array.isArray(participants) || participants.length !== (matchFormat === "singles" ? 1 : 3)) return json({error:"invalidData"},400);
    if (companionId != null && (typeof companionId !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(companionId)))
      return json({error:"invalidData"},400);
    const { data: id, error } = await supabase.rpc("create_participant_booking", {
      p_court_id: courtId,
      p_start_time: startTime,
      p_duration: Number(duration),
      p_match_format: matchFormat,
      p_participants: participants,
      p_companion: companionId ?? null,
    });
    if (error) return databaseError(error);
    const [saved, court] = await Promise.all([
      supabase
        .from("bookings")
        .select("id,user_id,court_id,players,start_time,end_time,status,payment_status,match_format,participants")
        .eq("id", id)
        .single(),
      supabase.from("courts").select("name").eq("id", courtId).single(),
    ]);
    if (saved.error || court.error) return json({ error: "error" }, 503);
    const booking: Booking = { ...saved.data, court_name: court.data.name };
    return json(
      {
        booking,
        whatsapp: getWhatsAppMessage(booking, getLocale(input.locale)),
      },
      201,
    );
  } catch {
    return json({ error: "invalidData" }, 400);
  }
}
