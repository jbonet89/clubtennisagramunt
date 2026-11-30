"use client";

import Image from "next/image";
import { IconArrowUpRight, IconCalendarEvent, IconCheck, IconKey, IconLeaf, IconPlus, IconUsers } from "@tabler/icons-react";
import { Link } from "@/i18n/navigation";
import { formatBooking, formatCourtName, type Booking } from "@/lib/bookings";
import { portalCopy } from "@/messages/portal";
import type { Locale } from "@/i18n/routing";
import type { MemberCopy } from "@/messages/members";
import { CalendarReminder } from "./member-activity";
import { Button } from "./ui/button";

export function NextMatch({
  booking,
  locale,
  userId,
  copy,
  onNewBooking,
}: {
  booking: Booking;
  locale: Locale;
  userId: string;
  copy: MemberCopy;
  onNewBooking?: () => void;
}) {
  const t = portalCopy[locale];
  const { date, time } = formatBooking(booking, locale);
  return (
    <section className="next-match" aria-labelledby="next-match-title">
      <header>
        <h2 id="next-match-title"><IconCalendarEvent size={18} aria-hidden="true" />{t.next}</h2>
        <span className="booking-badge"><IconCheck size={12} aria-hidden="true" />{copy.confirmed}</span>
      </header>
      <div className="next-match-detail">
        <p className="next-match-time">{time}</p>
        <p>{date}</p>
        <p className="next-match-court">{formatCourtName(booking.court_name, locale)}</p>
        <p className="next-match-players"><IconUsers size={15} aria-hidden="true" />{booking.players}</p>
      </div>
      {onNewBooking && (
        <Button className="next-match-new" onClick={onNewBooking}>
          <IconPlus size={18} aria-hidden="true" />{t.newBooking}
        </Button>
      )}
      <div className="next-match-actions">
        <CalendarReminder booking={booking} userId={userId} />
        <Link href="/socis?section=bookings">{t.view}<IconArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}

export function BookingRules({ locale }: { locale: Locale }) {
  const t = portalCopy[locale];
  return (
    <aside className="portal-rules" aria-labelledby="portal-rules-title">
      <h2 id="portal-rules-title"><IconLeaf size={19} aria-hidden="true" />{t.rules}</h2>
      <ul>
        <li><IconKey size={19} aria-hidden="true" />{t.keys}</li>
        <li><IconCalendarEvent size={19} aria-hidden="true" />{t.cancellation}</li>
        <li><IconLeaf size={19} aria-hidden="true" />{t.maintenance}</li>
      </ul>
    </aside>
  );
}

export function CourtCare({locale}:{locale:Locale}) {
  const t=portalCopy[locale];
  return <section className="court-care"><Image src="/images/pista-terra-original.png" alt="" width={200} height={160}/><div><h2>{t.care}</h2><p>{t.careBody}</p></div></section>;
}
