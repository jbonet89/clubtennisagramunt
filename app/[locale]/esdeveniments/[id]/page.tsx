import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { IconArrowLeft } from "@tabler/icons-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { eventDateLabel } from "@/lib/club-events";
import { cleanEventHtml, publicEvent } from "@/lib/club-events-server";
import { eventCopy } from "@/messages/events";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const event = await publicEvent(id);
  if (!event) notFound();
  return { title: `${event.title} · Club Tennis Agramunt`, description: event.subtitle || undefined };
}

export default async function EventPage({ params }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const event = await publicEvent(id);
  if (!event) notFound();

  return (
    <main className="event-detail section">
      <Link className="text-link" href="/#events">
        <IconArrowLeft size={18} aria-hidden="true" />{eventCopy[locale].back}
      </Link>
      <article>
        <header>
          <p className="event-date">{eventDateLabel(event, locale)}</p>
          <h1>{event.title}</h1>
          {event.subtitle && <p className="event-subtitle">{event.subtitle}</p>}
        </header>
        {event.image_path && <div className="event-detail-photo">
          <Image src={`/api/events/photo/${event.image_path}`} alt="" fill sizes="(max-width: 1000px) 100vw, 900px" unoptimized />
        </div>}
        <div className="event-rich event-description" dangerouslySetInnerHTML={{ __html: cleanEventHtml(event.body_html) }} />
      </article>
    </main>
  );
}
