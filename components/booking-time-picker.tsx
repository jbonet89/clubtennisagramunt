"use client";

import { useId, useRef } from "react";
import { IconCheck, IconChevronDown, IconClock } from "@tabler/icons-react";
import type { Locale } from "@/i18n/routing";

const copy = {
  ca: {
    choose: "Veure disponibilitat del dia",
    change: "Canviar hora",
    empty: "No queden hores disponibles aquest dia.",
    times: "Hores disponibles",
    loading: "Carregant horaris…",
    error: "Disponibilitat no accessible",
  },
  es: {
    choose: "Ver disponibilidad del día",
    change: "Cambiar hora",
    empty: "No quedan horas disponibles este día.",
    times: "Horas disponibles",
    loading: "Cargando horarios…",
    error: "Disponibilidad no accesible",
  },
  en: {
    choose: "View day availability",
    change: "Change time",
    empty: "No available times remain on this day.",
    times: "Available times",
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
  slots: { value: string; label: string }[] | null;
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
  const selected = slots?.find((slot) => slot.value === value);

  function collapse() {
    onOpenChange(false);
    trigger.current?.focus();
  }

  return (
    <div className="time-picker" onKeyDown={(event) => {
      if (open && event.key === "Escape") {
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
        aria-expanded={open && !disabled}
        aria-controls={id}
        onClick={() => onOpenChange(!open)}
      >
        {selected ? <IconCheck size={20} aria-hidden="true" /> : <IconClock size={20} aria-hidden="true" />}
        <span>
          <strong>{disabled ? t.error : selected ? selected.label.split(" (")[0] : t.choose}</strong>
          <small>{duration} min · {selected ? t.change : "Europe/Madrid"}</small>
        </span>
        <IconChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={id} className="time-picker-panel" hidden={!open || disabled}>
        {slots === null ? (
          <p role="status">{t.loading}</p>
        ) : slots.length === 0 ? (
          <p role="status">{t.empty}</p>
        ) : (
          <div className="time-picker-blocks" role="group" aria-label={t.times}>
            {slots.map((slot) => (
              <button
                type="button"
                key={slot.value}
                data-start={slot.value}
                aria-label={slot.label}
                aria-pressed={slot.value === value}
                onClick={() => {
                  onChange(slot.value);
                  collapse();
                }}
              >
                {slot.label.split(" – ")[0]}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
