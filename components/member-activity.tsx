"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import { IconTrophy, IconBallTennis, IconCalendar, IconArrowUpRight, IconPlus, IconCheck, IconChartBar } from "@tabler/icons-react";
import { Link } from "@/i18n/navigation";
import { portalCopy } from "@/messages/portal";
import { buttonVariants } from "./ui/button";
import { activityCopy } from "@/messages/activity";
import { accountCopy } from "@/messages/account";
import { bookingReminderTag, claimBookingReminder } from "@/lib/booking-reminders";
import type { Locale } from "@/i18n/routing";
import { formatCourtName, type Booking } from "@/lib/bookings";
type Score = {
  booking_id: string;
  user_id: string;
  sets: number[][];
  partner_index: number | null;
  confirmed_at: string | null;
  reviewer_id: string | null;
  updated_at: string;
};
type Result = Score & { bookings: Pick<Booking, "user_id" | "participants"> };
type ResultResponse = { result: Score };

async function post(value: unknown) {
  const response = await fetch("/api/activity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

async function loadResults(signal?: AbortSignal): Promise<Result[]> {
  const response = await fetch("/api/activity", { cache: "no-store", signal });
  if (!response.ok) throw Error();
  return (await response.json()).results;
}

function personalSets(result: Result, userId: string) {
  const { bookings, sets, partner_index } = result;
  const onFirstSide = bookings.user_id === userId ||
    (partner_index !== null && bookings.participants?.[partner_index]?.member_id === userId);
  return onFirstSide ? sets : sets.map(([first, second]) => [second, first]);
}

export function MemberActivity({ bookings, userId, locale = "ca", initialBookingId = "" }: {
  bookings: Booking[];
  userId: string;
  locale?: Locale;
  initialBookingId?: string;
}) {
 const t = activityCopy[locale];
 const portal = portalCopy[locale];
 const [chosenBooking,setChosenBooking]=useState(initialBookingId);
 const [editingCorrection,setEditingCorrection]=useState(false);
 const [scoreSets,setScoreSets]=useState<string[][]>([["",""],["",""],["",""]]);
 const [partnerIndex,setPartnerIndex]=useState<number | null>(null);
 const [search,setSearch]=useState("");
 const [format,setFormat]=useState("");
 const [results,setResults]=useState<Result[]>([]);
 const [message,setMessage]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 useEffect(() => {
   const controller = new AbortController();
   loadResults(controller.signal)
     .then(data => { if (!controller.signal.aborted) setResults(data); })
     .catch(() => { if (!controller.signal.aborted) setMessage(t.error); })
     .finally(() => { if (!controller.signal.aborted) setLoading(false); });
   return () => controller.abort();
 },[t]);
 const eligible=bookings.filter(b=>b.status==="confirmed"&&new Date(b.end_time).getTime()<=Date.now());
 const shown=eligible.filter(b=>(!format||b.match_format===format)&&`${b.players} ${formatCourtName(b.court_name, locale)} ${b.court_name}`.toLocaleLowerCase(locale).includes(search.toLocaleLowerCase(locale)));
 const selected = eligible.find(booking => booking.id === chosenBooking) ?? eligible[0];
 const existing = results.find(result => result.booking_id === selected?.id);
 const people = selected?.participants ?? [];
 const doubles = selected?.match_format === "doubles";
 const shared = people.some(person => person.kind === "member" && person.member_id !== selected?.user_id);
 const assignedReviewer = existing?.reviewer_id;
 const canReview = Boolean(shared && existing && existing.user_id !== userId && !existing.confirmed_at &&
   (!assignedReviewer || assignedReviewer === userId ||
    (assignedReviewer !== selected?.user_id && !people.some(person => person.member_id === assignedReviewer))));
 const canEdit = !existing || (existing.user_id === userId && (!shared || !existing.confirmed_at)) ||
   (canReview && editingCorrection);
 const canConfirm = canReview && !editingCorrection && (!doubles || existing?.partner_index != null);
 const firstSide = people.length ? [people[0].name, partnerIndex ? people[partnerIndex]?.name : null].filter(Boolean).join(" / ") : portal.yourScore;
 const secondSide = people.length ? people.slice(1).filter((_, index) => index + 1 !== partnerIndex).map(person => person.name).join(" / ") : portal.rivalScore;

 useEffect(() => {
   setEditingCorrection(false);
 }, [selected?.id, existing]);

 useEffect(() => {
   const rows = existing?.sets.map(pair => pair.map(String)) ?? [];
   setScoreSets(Array.from({length: Math.max(3, rows.length)}, (_, i) => rows[i] ?? ["",""]));
   setPartnerIndex(existing?.partner_index ?? null);
 }, [selected?.id, existing, editingCorrection]);

 const confirmedResults = results.filter(result => result.confirmed_at);
 const totals=confirmedResults.reduce((a,r)=>{let own=0,other=0;personalSets(r,userId).forEach(([x,y])=>{a.games+=x;a.totalGames+=x+y;if(x>y){own++;a.sets++;}else other++;a.totalSets++;});if(own>other)a.wins++;if(own!==other)a.matches++;return a;},{wins:0,matches:0,games:0,totalGames:0,sets:0,totalSets:0});

 async function submit(event: FormEvent<HTMLFormElement>) {
   event.preventDefault();
   if (busy || loading || !selected || (!canEdit && !canConfirm)) return;
   setBusy(true);
   setMessage("");
   try {
     const score = canConfirm ? undefined : scoreSets.filter(pair => pair.some(Boolean)).map(pair => pair.map(Number));
     const { result }: ResultResponse = await post({
       action: canConfirm ? "confirmResult" : "saveResult",
       booking_id: selected.id,
       updated_at: existing?.updated_at,
       sets: score,
       partner_index: doubles ? partnerIndex : null,
     });
     setResults(current => [...current.filter(row => row.booking_id !== selected.id), { ...result, bookings: selected }]);
     setMessage(result.confirmed_at ? (canConfirm ? t.confirmed : t.saved) : t.proposed);
   } catch (error) {
     if (error instanceof Error && error.message === "RESULT_CHANGED") {
       try {
         setResults(await loadResults());
         setMessage(t.changed);
       } catch {
         setMessage(t.error);
       }
     } else {
       setMessage(t.saveError);
     }
   } finally {
     setBusy(false);
   }
 }
 const stats=[[t.wonMatches,totals.wins,totals.matches],[t.wonGames,totals.games,totals.totalGames],[t.wonSets,totals.sets,totals.totalSets]] as const;
 const outcome=(r:Result)=>{const won=personalSets(r,userId).filter(([a,b])=>a>b).length;const lost=r.sets.length-won;return won>lost?"win":won<lost?"loss":"draw";};
 return <div className="activity-layout">
  <div className="activity-primary">
   <header className="activity-heading"><p>{t.intro}</p></header>
   {message&&<p className="activity-message" role="status">{message}</p>}
   {loading?<p role="status">{t.loading}</p>:<div className="match-stat-cards">{stats.map(([label,value,total],i)=><section key={label} data-stat={i}><header><h3>{label}</h3>{i===0?<IconTrophy size={17}/>:i===1?<IconBallTennis size={17}/>:<IconChartBar size={17}/>}</header><div className="stat-fraction"><strong>{value}</strong><span>/ {total}</span><small>{total?Math.round(value/total*100):0}%</small></div><meter aria-label={label} min={0} max={total||1} value={value}/></section>)}</div>}
   <p className="activity-note">{t.draws}</p>
   <section id="match-result" className="result-editor"><header><h3><IconPlus size={20} aria-hidden="true"/>{portal.resultForm}</h3><span>{portal.noCost}</span></header>
   {!eligible.length?<p>{t.noMatches}</p>:<form onSubmit={submit} className="result-form">
     <label className="result-match">{t.match}<select name="booking_id" required value={selected?.id ?? ""} disabled={busy} onChange={e=>setChosenBooking(e.target.value)}>{eligible.map(b=><option key={b.id} value={b.id}>{new Date(b.start_time).toLocaleDateString(locale,{timeZone:"Europe/Madrid"})} · {formatCourtName(b.court_name, locale)} · {b.players}</option>)}</select></label>
     {doubles && (canEdit || partnerIndex !== null) && (
       <label className="result-match">{t.partner} · {people[0]?.name}
         <select required value={partnerIndex ?? ""} disabled={!canEdit || busy || loading}
           onChange={e => setPartnerIndex(e.target.value ? Number(e.target.value) : null)}>
           <option value="">{t.choosePartner}</option>
           {people.length < 4 && <option value={0}>{t.partnerRemoved}</option>}
           {people.slice(1).map((person, index) => <option key={index} value={index + 1}>{person.name}</option>)}
         </select>
       </label>
     )}
     {(!doubles || partnerIndex !== null) && (
       <fieldset className="set-entry" disabled={!canEdit || busy || loading}>
         <legend>{t.score}</legend>
         <p className="field-help">{firstSide} · {secondSide}</p>
         <div className="set-inputs">{scoreSets.map((pair,i)=><div className="set-input" key={i}><span>{portal.set} {i+1}</span><div>{pair.map((n,j)=><label key={j}><span className="sr-only">{portal.set} {i+1} · {j===0?firstSide:secondSide}</span><input type="number" inputMode="numeric" min={0} max={7} required={i===0||pair.some(Boolean)} value={n} placeholder="–" onChange={e=>setScoreSets(rows=>rows.map((row,k)=>k===i?row.map((v,l)=>l===j?e.target.value:v):row))}/></label>)}</div></div>)}</div>
         {canEdit && scoreSets.length<5&&<button type="button" className="add-set" onClick={()=>setScoreSets(rows=>[...rows,["",""]])}><IconPlus size={14} aria-hidden="true"/>{portal.addSet}</button>}
       </fieldset>
     )}
     <div className="result-form-footer">
       <p>{existing?.confirmed_at && !canEdit ? t.confirmed :
         existing && doubles && existing.partner_index === null ? t.awaitingTeams :
         canReview ? t.review : existing && shared ? t.awaitingConfirmation : t.help}</p>
       {canReview && <button type="button" disabled={busy || loading} onClick={() => setEditingCorrection(value => !value)}>
         {editingCorrection ? t.cancelCorrection : t.correct}
       </button>}
       {(canEdit || canConfirm) && <button type="submit" disabled={busy || loading || (doubles && partnerIndex === null)}>
         <IconCheck size={17} aria-hidden="true"/>{busy ? t.saving : canConfirm ? t.confirm : editingCorrection ? t.saveCorrection : t.save}
       </button>}
     </div>
   </form>}
   </section>
   <section className="result-history"><header><h3>{t.history}</h3><span>{eligible.length}</span></header>
   <div className="history-filters"><label>{t.search}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{t.mode}<select value={format} onChange={e=>setFormat(e.target.value)}><option value="">{t.all}</option><option value="singles">{t.singles}</option><option value="doubles">{t.doubles}</option></select></label></div>
   <div className="match-history">{shown.map(b=>{const r=results.find(r=>r.booking_id===b.id);const state=r?.confirmed_at?outcome(r):"pending";const date=new Date(b.start_time);return <article key={b.id}><time className="match-date" dateTime={b.start_time}><span>{date.toLocaleDateString(locale,{month:"short",timeZone:"Europe/Madrid"})}</span><strong>{date.toLocaleDateString(locale,{day:"2-digit",timeZone:"Europe/Madrid"})}</strong></time><div className="match-info"><h4>{b.players}</h4><p>{formatCourtName(b.court_name, locale)}{b.match_format?` · ${t[b.match_format]}`:""}</p><span>{date.toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Madrid"})}</span></div><div className="match-score" aria-label={t.score}>{(r ? (b.match_format === "doubles" && r.partner_index === null ? r.sets : personalSets(r,userId)) : []).map((pair,i)=><span key={i}><strong>{pair[0]}</strong><span>{pair[1]}</span></span>)}</div><div className="match-result"><span data-outcome={state}>{loading?t.loading:state !== "pending" ? portal[state] : r ? t.awaitingConfirmation : t.pending}</span><button type="button" aria-label={`${portal.resultForm} · ${b.players}`} onClick={()=>{setChosenBooking(b.id);document.querySelector('.result-editor')?.scrollIntoView({behavior:"smooth",block:"center"});}}><IconArrowUpRight size={17} aria-hidden="true"/></button></div></article>})}{!shown.length&&<p>{t.noResults}</p>}</div>
   </section>
  </div>
  <aside className="activity-aside">
   <section className="personal-record"><h3><IconTrophy size={19} aria-hidden="true"/>{portal.record}</h3><div><strong>{totals.wins}<small> / {totals.matches}</small></strong><span>{t.wonMatches}</span></div><p>{confirmedResults.length} {portal.matches}</p><ul>{confirmedResults.slice(-4).reverse().map(r=><li key={r.booking_id}><span>{formatCourtName(bookings.find(b=>b.id===r.booking_id)?.court_name ?? t.match, locale)}</span><strong>{personalSets(r,userId).map(s=>s.join("–")).join(" · ")}</strong></li>)}</ul></section>
   <section className="play-again"><IconBallTennis size={24} aria-hidden="true"/><h3>{portal.play}</h3><p>{portal.playBody}</p><Link href="/socis?section=reserve">{portal.reserve}<IconArrowUpRight size={17} aria-hidden="true"/></Link></section>
  </aside>
 </div>;
}

async function showBookingNotification(options: NotificationOptions) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;

  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active) {
      await registration.showNotification("Club Tennis Agramunt", options);
    }
  } catch {
    // The in-page reminder remains visible if the browser rejects the notification.
  }
}

async function closeBookingNotification(tag: string, bookingId: string) {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const notifications = await registration?.getNotifications() ?? [];
    for (const notification of notifications) {
      if (notification.tag === tag || notification.tag.startsWith(bookingId + ":")) notification.close();
    }
  } catch {
    // The reminder in the portal can still be dismissed.
  }
}

type BookingNotice = { tag: string; bookingId: string; text: string };

export function BookingReminders({ bookings, userId, locale }: {
  bookings: Booking[];
  userId: string;
  locale: Locale;
}) {
  const [notices, setNotices] = useState<BookingNotice[]>([]);
  const shown = useRef(new Set<string>());
  const labels = accountCopy[locale];

  useEffect(() => {
    let cancelled = false;

    function check() {
      if (cancelled) return;
      let minutes = 30;
      try {
        minutes = Number(localStorage.getItem("cta-reminder-" + userId) ?? 30);
      } catch {
        // Use the default when the browser blocks access to local storage.
      }

      const now = Date.now();
      const active = new Set<string>();
      const newNotices: BookingNotice[] = [];
      for (const booking of bookings) {
        const date = new Date(booking.start_time);
        const startsAt = date.getTime();
        const remaining = startsAt - now;
        const tag = bookingReminderTag(userId, booking.id, startsAt);
        if (!minutes || booking.status !== "confirmed" || remaining <= 0) continue;
        active.add(tag);
        if (remaining > minutes * 60000 || shown.current.has(tag)) continue;

        shown.current.add(tag);
        try {
          if (!claimBookingReminder(localStorage, userId, tag, startsAt, now)) continue;
        } catch {
          // The in-memory claim covers this page when storage is unavailable.
        }
        const start = date.toLocaleTimeString(locale, {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Madrid",
        });
        const text = labels.reminderNotice(formatCourtName(booking.court_name, locale), start);
        newNotices.push({ tag, bookingId: booking.id, text });
        void showBookingNotification({ body: text, tag });
      }
      setNotices((current) => {
        const visible = current.filter((notice) => active.has(notice.tag));
        return !newNotices.length && visible.length === current.length ? current : [...visible, ...newNotices];
      });
    }

    function refresh() {
      if (navigator.locks) void navigator.locks.request("cta-booking-reminders-" + userId, check).catch(check);
      else check();
    }

    function preferenceChanged() {
      refresh();
      try {
        if (localStorage.getItem("cta-reminder-" + userId) !== "0") return;
        for (const booking of bookings) {
          if (Date.parse(booking.start_time) <= Date.now()) continue;
          void closeBookingNotification(bookingReminderTag(userId, booking.id, Date.parse(booking.start_time)), booking.id);
        }
      } catch {
        // There is no persisted preference to apply when storage is unavailable.
      }
    }

    function storageChanged(event: StorageEvent) {
      if (event.key === "cta-reminder-" + userId) preferenceChanged();
    }

    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("cta-reminder-change", preferenceChanged);
    window.addEventListener("storage", storageChanged);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("cta-reminder-change", preferenceChanged);
      window.removeEventListener("storage", storageChanged);
    };
  }, [bookings, labels, locale, userId]);

  function dismiss(notice: BookingNotice) {
    setNotices((current) => current.filter(({ tag }) => tag !== notice.tag));
    void closeBookingNotification(notice.tag, notice.bookingId);
  }

  return notices.length ? (
    <div className="member-reminders">
      {notices.map((notice) => (
        <div className="member-reminder" key={notice.tag}>
          <p role="status">{notice.text}</p>
          <button type="button" onClick={() => dismiss(notice)}>{labels.dismissReminder}</button>
        </div>
      ))}
    </div>
  ) : null;
}

export function CalendarReminder({
  booking,
  userId,
  outlined = false,
}: {
  booking: Booking;
  userId: string;
  outlined?: boolean;
}) {
  function downloadReminder() {
    const minutes = Number(localStorage.getItem("cta-reminder-" + userId) ?? 30);
    const stamp = (date: string) =>
      new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const text = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//CTA//Reserves//CA",
      "BEGIN:VEVENT",
      `UID:${booking.id}@clubtennisagramunt`,
      `DTSTAMP:${stamp(new Date().toISOString())}`,
      `DTSTART:${stamp(booking.start_time)}`,
      `DTEND:${stamp(booking.end_time)}`,
      "SUMMARY:Reserva Club Tennis Agramunt",
      ...(minutes ? [
        "BEGIN:VALARM",
        `TRIGGER:-PT${minutes}M`,
        "ACTION:DISPLAY",
        "DESCRIPTION:Reserva de pista",
        "END:VALARM",
      ] : []),
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "reserva-cta.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button
      type="button"
      className={outlined ? buttonVariants({ variant: "outline", size: "sm" }) : "text-link"}
      onClick={downloadReminder}
    >
      {outlined && <IconCalendar size={17} aria-hidden="true" />}
      Afegir al calendari amb recordatori
    </button>
  );
}
