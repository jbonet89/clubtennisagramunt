import Image from "next/image";
import { connection } from "next/server";
import { IconArrowUpRight } from "@tabler/icons-react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { eventDateLabel } from "@/lib/club-events";
import { upcomingEvents } from "@/lib/club-events-server";
import { eventCopy } from "@/messages/events";

export async function UpcomingEvents({ locale }: { locale: Locale }) {
  await connection();
  const events = await upcomingEvents();
  const copy = eventCopy[locale];

  return (
    <section id="events" className="section home-events" aria-labelledby="events-title">
      <h2 id="events-title">{copy.heading}</h2>
      {events.length ? (
        <ul className="event-list">
          {events.map((event) => (
            <li key={event.id}>
              <Link className="event-card" href={`/esdeveniments/${event.id}`}>
                {event.image_path && <div className="event-card-photo">
                  <Image src={`/api/events/photo/${event.image_path}`} alt="" fill sizes="(max-width: 800px) 100vw, 40vw" unoptimized />
                </div>}
                <div className="event-card-copy">
                  <p className="event-date">{eventDateLabel(event, locale)}</p>
                  <h3>{event.title}<IconArrowUpRight size={20} aria-hidden="true" /></h3>
                  {event.subtitle && <p>{event.subtitle}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="event-empty">{copy.none}</p>}
    </section>
  );
}
