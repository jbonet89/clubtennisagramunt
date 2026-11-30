import { after, type NextRequest } from "next/server";
import { getMemberSession } from "@/lib/member-server";
import { sameOrigin } from "@/lib/api";
import { notifyMatchResultReviewers } from "@/lib/web-push-server";

const resultColumns = "booking_id,user_id,sets,partner_index,confirmed_at,updated_at,confirmation_due_at,reviewer_id";
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  const { supabase, profile } = await getMemberSession();
  if (!profile) return reply({ error: "Accés restringit" }, 401);
  const [results, details] = await Promise.all([
    supabase.from("member_results").select(`${resultColumns},bookings(user_id,participants)`)
      .order("updated_at"),
    supabase.from("profiles").select("full_name,phone").eq("id", profile.id).single(),
  ]);
  if (results.error || details.error)
    return reply({ error: "No s’han pogut carregar les dades" }, 503);
  const now = Date.now();
  return reply({
    results: results.data.map(result =>
      !result.confirmed_at && result.confirmation_due_at && Date.parse(result.confirmation_due_at) <= now
        ? { ...result, confirmed_at: result.confirmation_due_at }
        : result,
    ),
    profile: details.data,
  });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reply({ error: "Accés restringit" }, 403);
  const { supabase, profile } = await getMemberSession();
  if (!profile) return reply({ error: "Accés restringit" }, 401);
  try {
    const input = await request.json();
    if (input.action === "profile") {
      if (typeof input.full_name !== "string" || !input.full_name.trim() ||
          input.full_name.length > 100 || typeof input.phone !== "string" ||
          input.phone.length > 40)
        return reply({ error: "Revisa el nom i el telèfon" }, 400);
      const { error } = await supabase.from("profiles")
        .update({ full_name: input.full_name.trim(), phone: input.phone.trim() })
        .eq("id", profile.id);
      return error ? reply({ error: "No s’ha pogut desar" }, 400) : reply({ ok: true });
    }

    if (!profile.member_active || !["member", "admin"].includes(profile.role))
      return reply({ error: "Accés restringit" }, 403);
    const confirming = input.action === "confirmResult";
    if (typeof input.booking_id !== "string" ||
        !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.booking_id) ||
        (confirming && !input.updated_at) ||
        (!confirming && !Array.isArray(input.sets)))
      return reply({ error: "Dades incorrectes" }, 400);

    const { data, error } = await supabase.rpc("record_member_result", {
      p_booking_id: input.booking_id,
      p_sets: confirming ? null : input.sets,
      p_partner_index: confirming ? null : input.partner_index ?? null,
      p_expected_updated_at: input.updated_at ?? null,
    }).select(resultColumns).single();
    if (error?.code === "PT409") return reply({ error: "RESULT_CHANGED" }, 409);
    if (error?.code === "42501") return reply({ error: "Accés restringit" }, 403);
    if (error) return reply({ error: "No s’ha pogut desar el resultat" }, 400);
    if (!confirming && !data.confirmed_at && data.updated_at !== input.updated_at) {
      const origin = new URL(request.headers.get("origin")!).origin;
      after(() => notifyMatchResultReviewers(supabase, origin, data.booking_id, data.updated_at));
    }
    return reply({ result: data });
  } catch {
    return reply({ error: "Dades incorrectes" }, 400);
  }
}
