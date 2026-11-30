"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  IconCheck,
  IconPlus,
  IconSearch,
  IconUser,
  IconUsers,
} from "@tabler/icons-react";
import { isParticipantReady, type Participant } from "@/lib/bookings";
import type { Locale } from "@/i18n/routing";
import { bookingMembershipCopy } from "@/messages/booking-membership";

export const participantCopy = {
  ca: {
    mode: "Modalitat del partit", singles: "Individual", doubles: "Dobles",
    participants: "Participants", member: "Soci", guest: "Convidat · no soci",
    nonMember: "No soci", type: "Tipus de jugador", search: "Cerca un soci pel nom",
    name: "Nom i cognoms del convidat", prompt: "Escriu almenys 2 caràcters.",
    loading: "Cercant socis…", empty: "No s’han trobat socis disponibles.",
    error: "No s’ha pogut cercar.", retry: "Torna-ho a provar",
    player: "Jugador", you: "Tu", pending: "Pendent", add: "Afegeix",
    edit: "Canvia", close: "Tanca", done: "Fet",
    count: (added: number, total: number) => `${added} de ${total} afegits`,
    summary: "Resum de la reserva", history: "Els meus partits",
    filter: "Cerca per pista o jugador", all: "Totes les modalitats",
  },
  es: {
    mode: "Modalidad del partido", singles: "Individual", doubles: "Dobles",
    participants: "Participantes", member: "Socio", guest: "Invitado · no socio",
    nonMember: "No socio", type: "Tipo de jugador", search: "Busca un socio por nombre",
    name: "Nombre y apellidos del invitado", prompt: "Escribe al menos 2 caracteres.",
    loading: "Buscando socios…", empty: "No se han encontrado socios disponibles.",
    error: "No se ha podido buscar.", retry: "Volver a intentar",
    player: "Jugador", you: "Tú", pending: "Pendiente", add: "Añadir",
    edit: "Cambiar", close: "Cerrar", done: "Listo",
    count: (added: number, total: number) => `${added} de ${total} añadidos`,
    summary: "Resumen de la reserva", history: "Mis partidos",
    filter: "Busca por pista o jugador", all: "Todas las modalidades",
  },
  en: {
    mode: "Match format", singles: "Singles", doubles: "Doubles",
    participants: "Participants", member: "Member", guest: "Guest · non-member",
    nonMember: "Non-member", type: "Player type", search: "Search members by name",
    name: "Guest’s full name", prompt: "Enter at least 2 characters.",
    loading: "Searching members…", empty: "No available members found.",
    error: "Search failed.", retry: "Try again",
    player: "Player", you: "You", pending: "Pending", add: "Add",
    edit: "Change", close: "Close", done: "Done",
    count: (added: number, total: number) => `${added} of ${total} added`,
    summary: "Booking summary", history: "My matches",
    filter: "Search court or player", all: "All formats",
  },
};

type Format = "singles" | "doubles";
type MemberResult = { id: string; full_name: string };
type SearchResponse = { term: string; members: MemberResult[] } | { term: string; failed: true };

function Player({
  value, onChange, excluded, locale, index, open, onToggle, companion,
}: {
  value: Participant;
  onChange: (participant: Participant) => void;
  excluded: string[];
  locale: Locale;
  index: number;
  open: boolean;
  onToggle: () => void;
  companion?: boolean;
}) {
  const t = participantCopy[locale];
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [attempt, setAttempt] = useState(0);
  const term = query.trim();
  const isMember = value.kind === "member";
  const ready = isParticipantReady(value);
  const shouldSearch = open && isMember && !ready && term.length >= 2;

  useEffect(() => {
    setResponse(null);
    if (!shouldSearch) return;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const result = await fetch(`/api/members?q=${encodeURIComponent(term)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!result.ok) throw new Error("Member search failed");
        const { members } = await result.json() as { members: MemberResult[] };
        if (!controller.signal.aborted) setResponse({ term, members });
      } catch {
        if (!controller.signal.aborted) setResponse({ term, failed: true });
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [shouldSearch, term, attempt]);

  const current = response?.term === term ? response : null;
  const failed = shouldSearch && current && "failed" in current;
  const results = shouldSearch && current && "members" in current
    ? current.members.filter(result => !excluded.includes(result.id))
    : [];
  const searchStatus = !shouldSearch ? (ready ? "" : t.prompt)
    : !current ? t.loading
    : failed ? t.error
    : results.length === 0 ? t.empty
    : "";
  const slot = companion ? bookingMembershipCopy[locale].companion : `${t.player} ${index + 2}`;
  const action = open ? (ready ? t.done : t.close) : (ready ? t.edit : t.add);

  return (
    <li className="participant-row" aria-labelledby={`${id}-slot`}>
      <div className="participant-line">
        <span className="participant-icon" data-ready={ready} aria-hidden="true">
          {ready ? <IconCheck size={18} /> : <IconUser size={18} />}
        </span>
        <div className="participant-identity">
          <span id={`${id}-slot`} className="participant-meta">
            {slot} · {ready ? (isMember ? t.member : t.nonMember) : t.pending}
          </span>
          {ready && <strong>{value.name.trim()}</strong>}
        </div>
        <button
          ref={toggle}
          type="button"
          className="participant-action"
          aria-label={`${action} · ${slot}`}
          aria-expanded={open}
          aria-controls={`${id}-editor`}
          onClick={onToggle}
        >
          {!open && !ready && <IconPlus size={16} aria-hidden="true" />}
          {action}
        </button>
      </div>
      <div id={`${id}-editor`} hidden={!open}>
        {open && (
          <div className="participant-editor">
            {!companion && <label>
              {t.type}
              <select
                value={value.kind}
                onChange={event => {
                  setQuery("");
                  onChange({
                    kind: event.target.value === "guest" ? "guest" : "member",
                    name: "",
                  });
                }}
              >
                <option value="member">{t.member}</option>
                <option value="guest">{t.nonMember}</option>
              </select>
            </label>}
            {isMember ? (
              <div className="member-search">
                <label>
                  {t.search}
                  <span className="participant-search-field">
                    <IconSearch size={18} aria-hidden="true" />
                    <input
                      ref={searchInput}
                      type="search"
                      autoComplete="off"
                      maxLength={100}
                      aria-describedby={`${id}-status`}
                      value={ready ? value.name : query}
                      onChange={event => {
                        setQuery(event.target.value);
                        if (ready) onChange({ kind: "member", name: "" });
                      }}
                      onKeyDown={event => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                        }
                      }}
                    />
                  </span>
                </label>
                <p id={`${id}-status`} role="status" className="participant-help">
                  {searchStatus}
                </p>
                {failed && (
                  <button
                    type="button"
                    className="participant-action"
                    onClick={() => {
                      searchInput.current?.focus();
                      setAttempt(attempt + 1);
                    }}
                  >
                    {t.retry}
                  </button>
                )}
                {results.length > 0 && (
                  <ul className="participant-results">
                    {results.map(result => (
                      <li key={result.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onChange({ kind: "member", member_id: result.id, name: result.full_name });
                            setQuery("");
                            toggle.current?.focus();
                            onToggle();
                          }}
                        >
                          <IconUser size={17} aria-hidden="true" />
                          {result.full_name}
                          <IconPlus size={17} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <label>
                {t.name}
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={value.name}
                  onChange={event => onChange({ kind: "guest", name: event.target.value })}
                />
              </label>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function BookingCompanion({ locale, value, onChange, excluded }: {
  locale: Locale;
  value: Participant;
  onChange: (participant: Participant) => void;
  excluded: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p className="field-help">{bookingMembershipCopy[locale].companionHelp}</p>
      <ul className="participant-roster">
        <Player value={value} onChange={onChange} excluded={excluded} locale={locale}
          index={0} open={open} onToggle={() => setOpen(!open)} companion />
      </ul>
      {value.member_id && (
        <button type="button" className="participant-action"
          onClick={() => onChange({ kind: "member", name: "" })}>
          {bookingMembershipCopy[locale].removeCompanion}
        </button>
      )}
    </div>
  );
}

export function BookingParticipants({
  locale, mode, setMode, participants, onChange, name, userId,
}: {
  locale: Locale;
  mode: Format;
  setMode: (mode: Format) => void;
  participants: Participant[];
  onChange: (participants: Participant[]) => void;
  name: string;
  userId: string;
}) {
  const t = participantCopy[locale];
  const title = useId();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const total = mode === "singles" ? 2 : 4;
  const added = 1 + participants.filter(isParticipantReady).length;

  function changeFormat(format: Format) {
    if (format === mode) return;
    const slots = format === "singles" ? 1 : 3;
    if (openIndex !== null && openIndex >= slots) {
      setOpenIndex(isParticipantReady(participants[0]) ? null : 0);
    }
    setMode(format);
    onChange(Array.from({ length: slots }, (_, index) =>
      participants[index] ?? { kind: "member", name: "" },
    ));
  }

  return (
    <section className="booking-players" aria-labelledby={title}>
      <div className="participant-heading">
        <h3 id={title}><IconUsers size={20} aria-hidden="true" />{t.participants}</h3>
        <p className="participant-count" role="status">{t.count(added, total)}</p>
      </div>
      <div className="participant-formats" role="group" aria-label={t.mode}>
        {(["singles", "doubles"] as const).map(format => (
          <button
            type="button"
            key={format}
            aria-pressed={mode === format}
            onClick={() => changeFormat(format)}
          >
            {format === "singles"
              ? <IconUser size={18} aria-hidden="true" />
              : <IconUsers size={18} aria-hidden="true" />}
            {t[format]} · {format === "singles" ? 2 : 4}
          </button>
        ))}
      </div>
      <ul className="participant-roster">
        <li className="participant-self participant-line">
          <span className="participant-icon" data-ready="true" aria-hidden="true">
            <IconUser size={18} />
          </span>
          <div className="participant-identity">
            <span className="participant-meta">{t.player} 1 · {t.you}</span>
            <strong>{name}</strong>
          </div>
        </li>
        {participants.map((participant, index) => (
          <Player
            key={index}
            value={participant}
            index={index}
            locale={locale}
            open={openIndex === index}
            excluded={[userId, ...participants.filter((_, slot) => slot !== index)
              .map(other => other.member_id ?? "")]}
            onToggle={() => setOpenIndex(openIndex === index ? null : index)}
            onChange={value => onChange(participants.map((other, slot) =>
              index === slot ? value : other,
            ))}
          />
        ))}
      </ul>
    </section>
  );
}
