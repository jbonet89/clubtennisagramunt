import { DateTime } from "luxon";
import type { Locale } from "@/i18n/routing";
import type { MembershipCategory } from "./membership";
import type { bookingMembershipCopy } from "@/messages/booking-membership";

export const CLUB_ZONE = "Europe/Madrid";
export type Court = {
  id: string;
  name: string;
  surface: string;
  status: string;
};
export type ClubSettings = {
  opening_minute: number;
  closing_minute: number;
  booking_horizon_days: number;
};
export type OccupiedSlot = {
  court_id: string;
  start_time: string;
  end_time: string;
  mine?: boolean;
};
export type Participant = { kind: "member" | "guest"; member_id?: string; name: string };
export type BookingMembershipError = Extract<keyof typeof bookingMembershipCopy.ca, `booking${string}`>;
export type BookingPermission = {
  category?: MembershipCategory | "legacy" | null;
  season: string;
  reason?: BookingMembershipError | null;
  remaining?: number | null;
};
export function isParticipantReady(participant: Participant) {
  return participant.kind === "member"
    ? Boolean(participant.member_id)
    : participant.name.trim().length >= 2;
}
export type Booking = {
  user_id: string;
  match_format?: "singles" | "doubles" | null;
  participants?: Participant[];
  id: string;
  court_id: string;
  players: string;
  start_time: string;
  end_time: string;
  status: "confirmed" | "cancelled";
  payment_status: string;
  court_name: string;
};
export type Profile = {
  phone?: string | null;
  id: string;
  full_name: string;
  email: string;
  role: string;
  member_active: boolean;
};

const courtCopy = {
  ca: { court: "Pista", clay: "Terra batuda", hardcourt: "Ràpida" },
  es: { court: "Pista", clay: "Tierra batida", hardcourt: "Rápida" },
  en: { court: "Court", clay: "Clay", hardcourt: "Hard court" },
};

function clubCourtNumber(name: string) {
  // Match the seeded names so other courts keep their own names.
  if (name === "Pista 3 - Terra Batuda") return 3;
  if (name === "Pista 4 - Pista Blava / Quick") return 4;
}

export function getCourtLabels(court: Court, locale: Locale) {
  const copy = courtCopy[locale];
  const number = clubCourtNumber(court.name);
  return {
    name: number ? `${copy.court} ${number}` : court.name,
    surface: court.surface === "clay" ? copy.clay : copy.hardcourt,
    decorativeLabel: number ? `${copy.court} ${String(number).padStart(2, "0")}` : undefined,
  };
}

export function formatCourtName(name: string, locale: Locale) {
  const copy = courtCopy[locale];
  const number = clubCourtNumber(name);
  if (!number) return name;
  return `${copy.court} ${number} · ${number === 3 ? copy.clay : copy.hardcourt}`;
}

export function clubToday() {
  return DateTime.now().setZone(CLUB_ZONE).toISODate()!;
}
export function validDay(day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    DateTime.fromISO(day, { zone: CLUB_ZONE }).isValid
  );
}
export function formatBooking(booking: Booking, locale: Locale) {
  const start = DateTime.fromISO(booking.start_time)
    .setZone(CLUB_ZONE)
    .setLocale(locale);
  const end = DateTime.fromISO(booking.end_time)
    .setZone(CLUB_ZONE)
    .setLocale(locale);
  return {
    date: start.toLocaleString({
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    time: `${start.toFormat("HH:mm")} - ${end.toFormat("HH:mm")} h`,
  };
}
export function getWhatsAppMessage(booking: Booking, locale: Locale) {
  const words = {
    ca: {
      date: "Data",
      time: "Horari",
      court: "Pista",
      players: "Jugadors",
      access: "Accés",
      keys: "Claus de soci",
      confirmed: "Reserva confirmada des de la web oficial del CTA",
    },
    es: {
      date: "Fecha",
      time: "Horario",
      court: "Pista",
      players: "Jugadores",
      access: "Acceso",
      keys: "Llaves de socio",
      confirmed: "Reserva confirmada desde la web oficial del CTA",
    },
    en: {
      date: "Date",
      time: "Time",
      court: "Court",
      players: "Players",
      access: "Access",
      keys: "Member keys",
      confirmed: "Booking confirmed on the official CTA website",
    },
  }[locale];
  const { date, time } = formatBooking(booking, locale);
  const text = [
    "🎾 *CLUB TENNIS AGRAMUNT 1974* 🎾",
    "━━━━━━━━━━━━━━━━━━━━━━",
    `📅 *${words.date}:* ${date}`,
    `⏰ *${words.time}:* ${time}`,
    `📍 *${words.court}:* ${formatCourtName(booking.court_name, locale)}`,
    `👥 *${words.players}:* ${booking.players}`,
    `🔒 *${words.access}:* ${words.keys}`,
    "━━━━━━━━━━━━━━━━━━━━━━",
    `✅ _${words.confirmed}_`,
  ].join("\n");
  return { text, url: `https://wa.me/?text=${encodeURIComponent(text)}` };
}
export type BookingTimeSlot = {
  value: string;
  label: string;
  time: string;
  state: "free" | "busy" | "mine";
  canStart: boolean;
};

export function getBookingTimeSlots(
  day: string,
  duration: number,
  settings: ClubSettings,
  occupied: OccupiedSlot[],
  courtId: string,
) {
  if (!validDay(day)) return [];
  const startOfDay = DateTime.fromISO(day, { zone: CLUB_ZONE });
  const open = startOfDay.set({
    hour: Math.floor(settings.opening_minute / 60),
    minute: settings.opening_minute % 60,
  });
  const close =
    settings.closing_minute === 1440
      ? startOfDay.plus({ days: 1 })
      : startOfDay.set({
          hour: Math.floor(settings.closing_minute / 60),
          minute: settings.closing_minute % 60,
        });
  const now = DateTime.now();
  const reservations = occupied
    .filter((slot) => slot.court_id === courtId)
    .map((slot) => ({
      start: Date.parse(slot.start_time),
      end: Date.parse(slot.end_time),
      mine: slot.mine,
    }));
  const result: BookingTimeSlot[] = [];
  for (
    let start = open;
    start.plus({ minutes: 30 }) <= close;
    start = start.plus({ minutes: 30 })
  ) {
    const blockEnd = start.plus({ minutes: 30 });
    if (blockEnd <= now) continue;

    const startMillis = start.toMillis();
    const reservation = reservations.find(
      (slot) => slot.start < blockEnd.toMillis() && slot.end > startMillis,
    );
    if (start <= now && !reservation) continue;

    const end = start.plus({ minutes: duration });
    const canStart = start > now && end <= close && !reservations.some(
      (slot) => slot.start < end.toMillis() && slot.end > startMillis,
    );
    const time = start.toFormat("HH:mm");
    const labelEnd = canStart ? end : blockEnd;
    result.push({
      value: start.toUTC().toISO()!,
      label: `${time} – ${labelEnd.toFormat("HH:mm")} (${start.toFormat("ZZ")})`,
      time,
      state: reservation ? (reservation.mine ? "mine" : "busy") : "free",
      canStart,
    });
  }
  return result;
}

export function getAvailableSlots(
  ...args: Parameters<typeof getBookingTimeSlots>
) {
  return getBookingTimeSlots(...args)
    .filter((slot) => slot.canStart)
    .map(({ value, label }) => ({ value, label }));
}
