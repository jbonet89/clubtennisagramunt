"use client";

import { useId, useRef, useState } from "react";
import { IconCheck, IconChevronDown, IconClock } from "@tabler/icons-react";
import type { BookingTimeSlot } from "@/lib/bookings";
import type { Locale } from "@/i18n/routing";

const copy = {
  ca: {
    choose: "Veure disponibilitat del dia",
    change: "Canviar hora",
    empty: "No queden hores disponibles aquest dia.",
    times: "Horari del dia",
    free: "Lliure",
    busy: "Ocupat",
    mine: "Reservat per mi",
    selected: "Tram seleccionat",
    short: "Sense prou temps consecutiu",
    loading: "Carregant horaris…",
    error: "Disponibilitat no accessible",
  },
  es: {
    choose: "Ver disponibilidad del día",
    change: "Cambiar hora",
    empty: "No quedan horas disponibles este día.",
    times: "Horario del día",
    free: "Libre",
    busy: "Ocupado",
    mine: "Reservado por mí",
    selected: "Tramo seleccionado",
    short: "Sin tiempo consecutivo suficiente",
    loading: "Cargando horarios…",
    error: "Disponibilidad no accesible",
  },
  en: {
    choose: "View day availability",
    change: "Change time",
    empty: "No available times remain on this day.",
    times: "Daily schedule",
    free: "Available",
    busy: "Booked",
    mine: "Booked by me",
    selected: "Selected block",
    short: "Not enough consecutive time",
    loading: "Loading times…",
    error: "Availability unavailable",
  },
};

export function BookingTimePicker({
  duration,
  slots,
  value,
  onChange,
  open,
  onOpenChange,
  locale,
  disabled = false,
}: {
  duration: number;
  slots: BookingTimeSlot[] | null;
  value: string;
  onChange: (value: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: Locale;
  disabled?: boolean;
}) {
  const t = copy[locale];
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [closingAfterSelection, setClosingAfterSelection] = useState(false);
  const expanded = open && !disabled;
  const selected = slots?.find((slot) => slot.value === value && slot.canStart);
  const selectedStart = selected ? Date.parse(selected.value) : Infinity;
  const selectedEnd = selectedStart + duration * 60_000;

  function collapse(afterSelection = false) {
    setClosingAfterSelection(afterSelection);
    onOpenChange(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <div className="time-picker" onKeyDown={(event) => {
      if (expanded && event.key === "Escape") {
        event.preventDefault();
        collapse();
      }
    }}>
      <button
        ref={trigger}
        className="time-picker-trigger"
        type="button"
        data-selected={Boolean(selected)}
        disabled={disabled}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => {
          setClosingAfterSelection(false);
          onOpenChange(!open);
        }}
      >
        {selected ? <IconCheck size={20} aria-hidden="true" /> : <IconClock size={20} aria-hidden="true" />}
        <span>
          <strong>{disabled ? t.error : selected ? selected.label.split(" (")[0] : t.choose}</strong>
          <small>{duration} min · {selected ? t.change : "Europe/Madrid"}</small>
        </span>
        <IconChevronDown size={18} aria-hidden="true" />
      </button>
      <div
        id={id}
        className="time-picker-region"
        data-open={expanded}
        data-selection-close={closingAfterSelection && Boolean(selected) && !disabled}
        inert={!expanded}
      >
        <div className="time-picker-clip">
          <div className="time-picker-panel">
            {slots === null ? (
              <p role="status">{t.loading}</p>
            ) : (
              <>
                <ul className="time-picker-legend">
                  {(["free", "busy", "mine"] as const).map((state) => (
                    <li key={state} data-state={state}>
                      <span className="time-picker-swatch" aria-hidden="true">
                        {state === "mine" && <IconCheck size={11} />}
                      </span>
                      {t[state]}
                    </li>
                  ))}
                </ul>
                {slots.length > 0 && (
                  <div className="time-picker-blocks" role="group" aria-label={t.times}>
                    {slots.map((slot) => {
                      const start = Date.parse(slot.value);
                      const inSelection = start >= selectedStart && start < selectedEnd;
                      const isContinuation = inSelection && slot.value !== value;
                      const label = isContinuation ? slot.time : slot.label;
                      const details = inSelection
                        ? t.selected
                        : slot.state === "free" && !slot.canStart ? t.short : t[slot.state];
                      return (
                        <button
                          type="button"
                          key={slot.value}
                          data-start={slot.value}
                          data-state={slot.state}
                          data-in-selection={inSelection}
                          aria-label={`${label} · ${details}`}
                          aria-pressed={slot.canStart ? slot.value === value : undefined}
                          disabled={!slot.canStart}
                          onClick={() => {
                            onChange(slot.value);
                            collapse(true);
                          }}
                        >
                          {slot.time}
                          {slot.state === "mine" && <IconCheck size={13} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                {!slots.some((slot) => slot.canStart) && <p role="status">{t.empty}</p>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
