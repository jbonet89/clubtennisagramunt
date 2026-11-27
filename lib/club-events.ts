import type { Locale } from "@/i18n/routing";

export const eventStatuses = ["draft", "published", "finished"] as const;
export type EventStatus = (typeof eventStatuses)[number];
export type ClubEvent = {
  id: string;
  title: string;
  subtitle: string;
  body_html: string;
  start_date: string;
  end_date: string;
  status: EventStatus;
  image_path: string | null;
  updated_at: string;
};

export type EventSummary = Pick<ClubEvent, "id" | "title" | "subtitle" | "image_path" | "start_date" | "end_date">;

export const eventPhotoBucket = "club-event-photos";
export const eventPhotoLimit = 3 * 1024 * 1024;
export const eventPhotoPattern = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
export const eventUuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

const siteLanguages = { ca: "ca-ES", es: "es-ES", en: "en-GB" };

export function clubToday() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function eventDateLabel(event: Pick<ClubEvent, "start_date" | "end_date">, locale: Locale) {
  const formatter = new Intl.DateTimeFormat(siteLanguages[locale], {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
  const start = new Date(event.start_date + "T00:00:00Z");
  const end = new Date(event.end_date + "T00:00:00Z");
  return event.start_date === event.end_date ? formatter.format(start) : formatter.formatRange(start, end);
}
