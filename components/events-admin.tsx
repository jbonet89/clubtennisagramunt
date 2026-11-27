"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { IconPlus, IconPencil } from "@tabler/icons-react";
import { eventDateLabel, eventStatuses, type ClubEvent } from "@/lib/club-events";
import type { Locale } from "@/i18n/routing";
import { eventCopy } from "@/messages/events";
import { EventEditor } from "./event-editor";

type Copy = (typeof eventCopy)[keyof typeof eventCopy];

function EventForm({ initial, copy, onSave, onCancel, onConflict }: {
  initial: ClubEvent | null;
  copy: Copy;
  onSave: () => void;
  onCancel: () => void;
  onConflict: () => void;
}) {
  const [description, setDescription] = useState(initial?.body_html ?? "");
  const [startDate, setStartDate] = useState(initial?.start_date ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("description", description);
    if (initial) {
      form.set("id", initial.id);
      form.set("revision", initial.updated_at);
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/events", { method: "POST", body: form });
      if (response.ok) {
        onSave();
      } else if (response.status === 409) {
        onConflict();
      } else {
        const result = await response.json();
        const key = result.error as "invalidData" | "incomplete" | "fileError";
        setError(key === "invalidData" || key === "incomplete" || key === "fileError" ? copy[key] : copy.error);
      }
    } catch {
      setError(copy.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="event-admin-form" onSubmit={save}>
      <h3>{initial ? initial.title : copy.create}</h3>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <label>{copy.title}<input name="title" required maxLength={120} defaultValue={initial?.title} /></label>
        <label>{copy.subtitle}<input name="subtitle" maxLength={220} defaultValue={initial?.subtitle} /></label>
        <div className="event-date-fields">
          <label>{copy.start}<input name="start" type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
          <label>{copy.end}<input name="end" type="date" min={startDate || undefined} defaultValue={initial?.end_date === initial?.start_date ? "" : initial?.end_date} /></label>
        </div>
        <p className="field-help">{copy.dateHelp}</p>
        <label><span id="event-state-label">{copy.state}</span><select name="status" aria-labelledby="event-state-label" defaultValue={initial?.status ?? "draft"}>
          {eventStatuses.map((status) => <option key={status} value={status}>{copy.statuses[status]}</option>)}
        </select></label>
        {initial?.image_path && <Image className="event-admin-photo" src={`/api/events/photo/${initial.image_path}`} alt="" width={240} height={135} unoptimized />}
        <label>{copy.photo}<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" aria-describedby="event-photo-help" /></label>
        <p className="field-help" id="event-photo-help">{copy.photoHelp}</p>
        <strong id="event-description-label">{copy.description}</strong>
        <EventEditor initial={initial?.body_html ?? ""} copy={copy} onChange={setDescription} />
        <div className="event-admin-actions">
          <button type="submit" className="admin-primary">{busy ? copy.saving : copy.save}</button>
          <button type="button" onClick={onCancel}>{copy.cancel}</button>
        </div>
      </fieldset>
    </form>
  );
}

export function EventsAdmin({ locale }: { locale: Locale }) {
  const copy = eventCopy[locale];
  const [events, setEvents] = useState<Pick<ClubEvent, "id" | "title" | "status" | "start_date" | "end_date">[]>();
  const [opening, setOpening] = useState(false);
  const [editor, setEditor] = useState<ClubEvent | null | undefined>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load(signal?: AbortSignal) {
    try {
      const response = await fetch("/api/admin/events", { signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setEvents(result.events);
      setError("");
    } catch {
      if (!signal?.aborted) setError(copy.error);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [locale]);

  async function open(id: string) {
    setOpening(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/events?id=${id}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setEditor(result.event);
    } catch {
      setError(copy.error);
    } finally {
      setOpening(false);
    }
  }

  function finish(message: string) {
    setEditor(undefined);
    setNotice(message);
    void load();
  }

  return (
    <section className="events-admin" aria-label={copy.admin}>
      <header>
        <h2>{copy.admin}</h2>
        {editor === undefined && <button type="button" className="admin-primary" disabled={opening} onClick={() => {
          setNotice("");
          setEditor(null);
        }}><IconPlus size={17} aria-hidden="true" />{copy.create}</button>}
      </header>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {editor !== undefined ? (
        <EventForm key={editor?.id ?? "new"} initial={editor} copy={copy}
          onSave={() => finish(copy.saved)} onCancel={() => setEditor(undefined)} onConflict={() => finish(copy.conflict)} />
      ) : events ? (
        events.length ? <ul className="events-admin-list">
          {events.map((event) => <li key={event.id}>
            <div>
              <h3>{event.title}</h3>
              <p>{eventDateLabel(event, locale)} · {copy.statuses[event.status]}</p>
            </div>
            <button type="button" disabled={opening} onClick={() => void open(event.id)} aria-label={`${copy.edit} ${event.title}`}>
              <IconPencil size={16} aria-hidden="true" />{copy.edit}
            </button>
          </li>)}
        </ul> : <p className="admin-empty">{copy.none}</p>
      ) : !error && <p role="status">{copy.loading}</p>}
    </section>
  );
}
