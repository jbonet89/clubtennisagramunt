"use client";

import { IconBrandWhatsapp, IconPlus } from "@tabler/icons-react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getWhatsAppMessage, type Booking } from "@/lib/bookings";
import type { MemberCopy } from "@/messages/members";
import { portalCopy } from "@/messages/portal";
import { CalendarReminder } from "./member-activity";
import { Button, buttonVariants } from "./ui/button";

export function BookingActions({ booking, locale, userId, copy, onNewBooking }: {
  booking: Booking;
  locale: Locale;
  userId: string;
  copy: MemberCopy;
  onNewBooking?: () => void;
}) {
  return (
    <>
      <div className="booking-actions">
        {onNewBooking && (
          <Button onClick={onNewBooking}>
            <IconPlus size={18} aria-hidden="true" />
            {portalCopy[locale].newBooking}
          </Button>
        )}
        <a
          className={buttonVariants({ variant: "outline" })}
          href={getWhatsAppMessage(booking, locale).url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconBrandWhatsapp size={18} aria-hidden="true" />
          {copy.share}
        </a>
        <CalendarReminder booking={booking} userId={userId} label={copy.addToCalendar} />
      </div>
      <p className="booking-reminder-help">
        {copy.bookingReminderHelp}{" "}
        <Link href="/socis?section=account&tab=notifications">{copy.bookingReminderSettings}</Link>
      </p>
    </>
  );
}
