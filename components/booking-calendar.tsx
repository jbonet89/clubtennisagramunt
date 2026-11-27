"use client";

import { useId, useRef, useState } from "react";
import { IconCalendar, IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import type { DateTime } from "luxon";
import type { Locale } from "@/i18n/routing";

const copy = {
  ca: { previous: "Mes anterior", next: "Mes següent", close: "Tanca el calendari" },
  es: { previous: "Mes anterior", next: "Mes siguiente", close: "Cerrar el calendario" },
  en: { previous: "Previous month", next: "Next month", close: "Close calendar" },
};

export function BookingCalendar({
  locale,
  min,
  max,
  selected,
  triggerLabel,
  selectedLabel,
  onSelect,
}: {
  locale: Locale;
  min: DateTime;
  max: DateTime;
  selected: DateTime;
  triggerLabel: string;
  selectedLabel?: string;
  onSelect: (day: string) => void;
}) {
  const t = copy[locale];
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [month, setMonth] = useState(() => selected.startOf("month"));
  const firstWeek = month.startOf("week");
  const previousMonth = month.minus({ months: 1 });
  const nextMonth = month.plus({ months: 1 });
  const canGoBack = previousMonth >= min.startOf("month");
  const canGoForward = nextMonth <= max.startOf("month");

  function showCalendar() {
    setMonth(selected >= min && selected <= max ? selected.startOf("month") : min.startOf("month"));
    dialog.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        className="more-booking-days"
        aria-label={selectedLabel ? `${triggerLabel} · ${selectedLabel}` : triggerLabel}
        aria-haspopup="dialog"
        aria-controls={id}
        aria-pressed={Boolean(selectedLabel)}
        onClick={showCalendar}
      >
        <IconCalendar size={16} aria-hidden="true" />
        {selectedLabel ? <strong>{selectedLabel}</strong> : <span>{triggerLabel}</span>}
      </button>
      <dialog ref={dialog} id={id} className="booking-calendar" aria-labelledby={`${id}-title`}>
        <header className="booking-calendar-header">
          <h2 id={`${id}-title`}>{triggerLabel}</h2>
          <button type="button" aria-label={t.close} onClick={() => dialog.current?.close()}>
            <IconX size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="booking-calendar-month">
          <button type="button" aria-label={t.previous} aria-disabled={!canGoBack} onClick={() => canGoBack && setMonth(previousMonth)}>
            <IconChevronLeft size={18} aria-hidden="true" />
          </button>
          <strong aria-live="polite">{month.toLocaleString({ month: "long", year: "numeric" })}</strong>
          <button type="button" aria-label={t.next} aria-disabled={!canGoForward} onClick={() => canGoForward && setMonth(nextMonth)}>
            <IconChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="booking-calendar-days">
          {Array.from({ length: 7 }, (_, index) => (
            <span key={index} aria-hidden="true">{firstWeek.plus({ days: index }).toFormat("ccc")}</span>
          ))}
          {Array.from({ length: month.weekday - 1 }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
          {Array.from({ length: month.daysInMonth ?? 0 }, (_, index) => {
            const day = month.plus({ days: index });
            const value = day.toISODate()!;
            return (
              <button
                key={value}
                type="button"
                disabled={day < min || day > max}
                aria-current={day.hasSame(min, "day") ? "date" : undefined}
                aria-pressed={day.hasSame(selected, "day")}
                aria-label={day.toLocaleString(fullDate)}
                onClick={() => {
                  dialog.current?.close();
                  onSelect(value);
                }}
              >
                {day.day}
              </button>
            );
          })}
        </div>
      </dialog>
    </>
  );
}

const fullDate = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
