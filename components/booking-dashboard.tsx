"use client";

import { IconBallTennis as RacketIcon, IconClock, IconCalendarEvent, IconArrowUpRight, IconSettings, IconX } from "@tabler/icons-react";
import { MemberAccount } from "./member-account";
import type { AccountTab } from "@/messages/account";
import { BookingCalendar } from "./booking-calendar";
import { MemberPush } from "./member-push";
import { removePushOnLogout } from "@/lib/web-push-browser";
import { BookingTimePicker } from "./booking-time-picker";
import { NextMatch, BookingRules, CourtCare } from "./member-booking-aside";
import { administrationCopy } from "@/messages/administration";
import { activityCopy } from "@/messages/activity";
import { portalCopy } from "@/messages/portal";
import { BookingCompanion, BookingParticipants, participantCopy } from "./booking-participants";
import type { BookingMembershipError, BookingPermission, Participant } from "@/lib/bookings";
import { bookingMembershipCopy } from "@/messages/booking-membership";
import { membershipCopy } from "@/messages/membership";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DateTime } from "luxon";
import { IconCalendar as CalendarDays, IconCheck as Check, IconCopy as Copy, IconLogout as LogOut, IconBrandWhatsapp as MessageCircle, IconPlus as Plus, IconRefresh as RefreshCw, IconUsers as Users, IconUser as UserRound } from "@tabler/icons-react";
import { adminPortalHref, getMemberReturn, type AdminTab, type MemberReturnSection } from "@/lib/admin";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { MemberCopy } from "@/messages/members";
import {
  CLUB_ZONE,
  clubToday,
  formatBooking,
  formatCourtName,
  getCourtLabels,
  getBookingTimeSlots,
  getWhatsAppMessage,
  isParticipantReady,
  type Booking,
  type ClubSettings,
  type Court,
  type OccupiedSlot,
  type Profile,
} from "@/lib/bookings";
import {
  MemberActivity,
  BookingReminders,
  CalendarReminder,
} from "./member-activity";
import { Button, buttonVariants } from "./ui/button";
import dynamic from "next/dynamic";
const MembershipOnboarding = dynamic(() =>
  import("./membership-onboarding").then((m) => m.MembershipOnboarding),
);
const AdminPanel = dynamic(() => import("./admin-panel").then(m=>m.AdminPanel));
const MembershipAdmin = dynamic(() =>
  import("./membership-admin").then((m) => m.MembershipAdmin),
);
import type { MembershipData } from "./membership-data";

function BookingAccessNotice({ permission, locale }: { permission: BookingPermission; locale: Locale }) {
  const copy = bookingMembershipCopy[locale];
  const category = permission.category === "legacy" ? copy.legacy
    : permission.category ? membershipCopy(locale)[permission.category] : copy.available;
  return (
    <div className="booking-access-notice">
      <strong>{category} · {copy.season} {permission.season}</strong>
      {permission.reason && <p>{copy[permission.reason]}</p>}
      {typeof permission.remaining === "number" && <p>{copy.remaining} · {permission.remaining}</p>}
    </div>
  );
}

export function BookingDashboard({
  section,
  resultBookingId,
  accountTab,
  administration,
  locale,
  copy,
  profile,
  notifications,
  courts,
  settings,
  initialBookings,
  initialMembers,
  membership,
  currentPermission,
}: {
  section: "reserve" | "bookings" | "members" | "account" | "matches" | "administration";
  resultBookingId?: string;
  accountTab?: AccountTab;
  administration?: { tab: AdminTab; returnSection: MemberReturnSection };
  locale: Locale;
  copy: MemberCopy;
  profile: Profile;
  notifications?: { publicKey?: string; canTest: boolean };
  courts: Court[];
  settings: ClubSettings;
  initialBookings: Booking[];
  initialMembers: Profile[];
  membership?: MembershipData;
  currentPermission?: BookingPermission;
}) {
  const active =
    profile.member_active && ["member", "admin"].includes(profile.role);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const router = useRouter();
  const [bookings, setBookings] = useState(initialBookings);
  useEffect(() => setBookings(initialBookings), [initialBookings]);
  const [members, setMembers] = useState(initialMembers);
  useEffect(() => setMembers(initialMembers), [initialMembers]);
  const [day, setDay] = useState(clubToday);
  const defaultCourtId = courts.find((court) => court.status === "active")?.id ?? "";
  const [courtId, setCourtId] = useState(defaultCourtId);
  const [duration, setDuration] = useState(60);
  const [startTime, setStartTime] = useState("");
  const [timesOpen, setTimesOpen] = useState(false);
  const t = participantCopy[locale];
  const portal = portalCopy[locale];
  const [mode, setMode] = useState<"singles" | "doubles">("singles");
  const [participants, setParticipants] = useState<Participant[]>([{kind:"member",name:""}]);
  const [companion, setCompanion] = useState<Participant>({ kind: "member", name: "" });
  const [permission, setPermission] = useState<BookingPermission | null>(null);
  const bookingCopy = bookingMembershipCopy[locale];
  const [historySearch, setHistorySearch] = useState("");
  const [historyFormat, setHistoryFormat] = useState("");
  const players = [profile.full_name,...participants.map(p=>p.name)].join(" · ");
  const validPlayers = participants.every(isParticipantReady);
  const [occupied, setOccupied] = useState<OccupiedSlot[] | null>(null);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [confirmation, setConfirmation] = useState<Booking | null>(null);
  const [formRequested, setFormRequested] = useState(false);
  const bookingHeading = useRef<HTMLHeadingElement>(null);
  const returningToForm = useRef(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");

  const now = DateTime.now().toMillis();
  const nextMatch = bookings
    .filter((booking) => booking.status === "confirmed" && Date.parse(booking.start_time) > now)
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))[0];
  const formVisible = active && section === "reserve" && !confirmation && (formRequested || !nextMatch);

  useEffect(() => {
    if (section !== "reserve" || (!confirmation && !returningToForm.current)) return;
    returningToForm.current = false;
    bookingHeading.current?.focus({ preventScroll: true });
    if (confirmation) {
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      bookingHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [confirmation, formVisible, section]);

  useEffect(() => {
    if (!formVisible) return;
    const controller = new AbortController();
    setOccupied(null);
    setPermission(null);
    setAvailabilityError(false);
    setStartTime("");
    fetch(`/api/bookings?day=${encodeURIComponent(day)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Availability unavailable");
        return response.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setOccupied(data.occupied);
          setPermission(data.permission ?? null);
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted && reason.name !== "AbortError") setAvailabilityError(true);
      });
    return () => controller.abort();
  }, [day, refresh, formVisible]);

  function selectCourt(nextCourt: string) {
    if (nextCourt === courtId) return;
    setCourtId(nextCourt);
    setStartTime("");
    setTimesOpen(true);
  }

  function selectDay(nextDay: string) {
    if (nextDay !== day) {
      setDay(nextDay);
      setStartTime("");
      setOccupied(null);
      setPermission(null);
      setAvailabilityError(false);
    }
    setTimesOpen(true);
  }

  const slots = occupied && courtId
    ? getBookingTimeSlots(day, duration, settings, occupied, courtId)
    : [];
  const validSlot = slots.some((slot) => slot.canStart && slot.value === startTime);
  const today = DateTime.fromISO(clubToday(), { zone: CLUB_ZONE, locale });
  const maxDay = today.plus({ days: settings.booking_horizon_days });
  const quickDays = Array.from(
    { length: Math.min(5, settings.booking_horizon_days + 1) },
    (_, index) => today.plus({ days: index }),
  );
  const selectedDate = DateTime.fromISO(day, { zone: CLUB_ZONE, locale });
  const hasOtherDates = !quickDays.some((date) => date.toISODate() === maxDay.toISODate());
  const selectedOtherDay = !quickDays.some((date) => date.toISODate() === day);
  const shortDate = (date: DateTime) => {
    const month = date.toLocaleString({ month: "short" });
    return `${date.day} ${month.charAt(0).toLocaleUpperCase(locale)}${month.slice(1)}`;
  };
  const fullDate = (date: DateTime) =>
    date.toLocaleString({ weekday: "long", day: "numeric", month: "long" });
  const shown = bookings.filter(b => (!historyFormat || b.match_format===historyFormat) && `${formatCourtName(b.court_name, locale)} ${b.court_name} ${b.players}`.toLocaleLowerCase(locale).includes(historySearch.toLocaleLowerCase(locale))).filter((booking) =>
    tab === "upcoming"
      ? booking.status === "confirmed" &&
        DateTime.fromISO(booking.start_time).toMillis() > now
      : booking.status === "cancelled" ||
        DateTime.fromISO(booking.start_time).toMillis() <= now,
  );
  const whatsapp = confirmation ? getWhatsAppMessage(confirmation, locale) : null;
  const confirmedWhen = confirmation ? formatBooking(confirmation, locale) : null;

  function startNewBooking() {
    returningToForm.current = true;
    setFormRequested(true);
    setDay(clubToday());
    setCourtId(defaultCourtId);
    setDuration(60);
    setStartTime("");
    setTimesOpen(false);
    setMode("singles");
    setParticipants([{ kind: "member", name: "" }]);
    setCompanion({ kind: "member", name: "" });
    setOccupied(null);
    setAvailabilityError(false);
    setRefresh((value) => value + 1);
    setError("");
    setBookingError("");
    setCopyStatus("");
    setConfirmation(null);
  }

  function apiError(value: unknown, report = setError) {
    const key = String(value);
    report((Object.hasOwn(bookingCopy, key) ? bookingCopy[key as BookingMembershipError] : copy[key as keyof MemberCopy]) ?? copy.error);
  }
  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !validSlot || !validPlayers || availabilityError || permission?.reason) return;
    setBusy("booking");
    setError("");
    setBookingError("");
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courtId, startTime, duration, players, locale, matchFormat: mode, participants, companionId: companion.member_id }),
      });
      const data = await response.json();
      if (!response.ok) {
        apiError(data.error, setBookingError);
        if (response.status === 409) setRefresh((value) => value + 1);
        return;
      }
      if (!data.booking?.id) throw new Error("Missing booking confirmation");
      setConfirmation(data.booking);
      setBookings((current) => [data.booking, ...current]);
      setRefresh((value) => value + 1);
      setTab("upcoming");
      router.refresh();
    } catch {
      setBookingError(copy.error);
    } finally {
      setBusy("");
    }
  }
  async function cancel(booking: Booking) {
    if (!window.confirm(copy.cancelConfirm)) return;
    setBusy(booking.id);
    setError("");
    try {
      const response = await fetch(`/api/bookings/${booking.id}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        apiError(data.error);
        return;
      }
      setBookings((current) =>
        current.map((row) =>
          row.id === booking.id ? { ...row, status: "cancelled" } : row,
        ),
      );
      if (confirmation?.id === booking.id) setConfirmation(null);
      setRefresh((value) => value + 1);
      router.refresh();
    } catch {
      setError(copy.error);
    } finally {
      setBusy("");
    }
  }
  async function changeMember(member: Profile, makeAdmin = false) {
    if (
      makeAdmin &&
      !window.confirm(copy.grantAdminConfirm.replace("{email}", member.email))
    )
      return;
    setBusy(member.id);
    setError("");
    try {
      const response = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: member.id,
          ...(makeAdmin
            ? { action: "grant_admin" }
            : { active: !member.member_active }),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        apiError(data.error);
        return;
      }
      setMembers((current) =>
        current.map((row) =>
          row.id === member.id
            ? {
                ...row,
                role: makeAdmin ? "admin" : "member",
                member_active: makeAdmin || !member.member_active,
              }
            : row,
        ),
      );
    } catch {
      setError(copy.error);
    } finally {
      setBusy("");
    }
  }
  async function logout() {
    setBusy("logout");
    try {
      await removePushOnLogout().catch(() => {});
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error();
      window.location.assign(`/${locale}/acces`);
    } catch {
      setError(copy.error);
      setBusy("");
    }
  }
  const minuteLabel = (value: number) =>
    `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

  const navigation = [
    { id: "reserve", label: copy.reserveNav, icon: CalendarDays },
    { id: "bookings", label: copy.bookingsNav, icon: IconCalendarEvent },
    {
      id: "matches",
      label:
        locale === "es" ? "Partidos" : locale === "en" ? "Matches" : "Partits",
      icon: RacketIcon,
    },
    { id: "account", label: copy.accountNav, icon: UserRound },
    ...(profile.role === "admin" && active ? [{id:"administration",label:administrationCopy[locale].navigation,icon:IconSettings}]:[]),
  ];
  if (administration && profile.role === "admin" && active) {
    return (
      <div className="member-workspace" data-section="administration">
        <BookingReminders bookings={bookings} userId={profile.id} locale={locale} />
        <AdminPanel locale={locale} {...administration} />
      </div>
    );
  }

  return (
    <div className="member-workspace" data-section={section} data-member-active={active?"true":"false"} data-admin={profile.role==="admin"&&active?"true":undefined}>
      <BookingReminders bookings={bookings} userId={profile.id} locale={locale} />
      <nav className="member-navigation" aria-label={copy.navigation}>
        {navigation
          .filter((item) => active || item.id === "account")
          .map(({ id, label, icon: Icon }) => (
            <Link
              key={id}
              data-nav={id}
              href={id === "administration" ? adminPortalHref("resum", getMemberReturn(section)) : "/socis?section=" + id}
              aria-current={section === id ? "page" : undefined}
            >
              <Icon size={21} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
      </nav>
      <div className="member-content" key={section}>
        {!(section === "account" && (active || membership)) && !(section === "reserve" && confirmation) && <h1
          className="member-section-heading"
        >
          {section === "matches" ? activityCopy[locale].title : section === "reserve" ? portal.reserve : navigation.find((item) => item.id === section)?.label}
        </h1>}
        {section === "reserve" && !confirmation && <p className="portal-intro">{portal.hello}, {profile.full_name}</p>}
        {section === "matches" && active && (
          <MemberActivity key={resultBookingId} bookings={bookings} userId={profile.id} locale={locale} initialBookingId={resultBookingId} />
        )}
        {section === "account" && !active && membership && (
          <><MembershipOnboarding locale={locale} initial={membership} profile={profile}/><div className="enrolment-account-actions"><Button variant="outline" onClick={logout} disabled={Boolean(busy)}><LogOut size={15} aria-hidden="true"/>{copy.logout}</Button></div></>
        )}
        {section === "account" && !active && notifications?.canTest && <MemberPush locale={locale} {...notifications} />}
        {section === "account" && active && (
          <MemberAccount profile={profile} locale={locale} copy={copy} tab={accountTab} notifications={notifications}>
            {currentPermission && <BookingAccessNotice permission={currentPermission} locale={locale} />}
            <Button variant="outline" onClick={logout} disabled={Boolean(busy)}>
              <LogOut size={16} aria-hidden="true" />
              {copy.logout}
            </Button>
          </MemberAccount>
        )}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {section === "reserve" && confirmation && whatsapp && confirmedWhen ? (
          <section
            className="booking-confirmation"
            data-testid="booking-confirmation"
            aria-labelledby="booking-confirmation-heading"
          >
            <h1 id="booking-confirmation-heading" className="confirmation-heading" ref={bookingHeading} tabIndex={-1}>
              <span className="confirmation-check"><Check size={22} aria-hidden="true" /></span>
              {copy.bookingSuccess}
            </h1>
            <div className="confirmation-summary">
              <h2>{formatCourtName(confirmation.court_name, locale)}</h2>
              <p className="confirmation-time">{confirmedWhen.time}</p>
              <p>{confirmedWhen.date}</p>
              <p className="confirmation-players">
                <Users size={17} aria-hidden="true" />
                <span>{confirmation.players}</span>
              </p>
              <p className="confirmation-price">{copy.free}</p>
            </div>
            <div className="share-actions">
              <a
                className={buttonVariants({ variant: "default" })}
                href={whatsapp.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={18} aria-hidden="true" />
                {copy.share}
              </a>
              <Button variant="outline" onClick={startNewBooking}>
                <Plus size={18} aria-hidden="true" />
                {copy.bookAgain}
              </Button>
            </div>
            <div className="confirmation-share-tools">
              <button
                type="button"
                className="confirmation-copy"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(whatsapp.text);
                    setCopyStatus(copy.copied);
                  } catch {
                    setCopyStatus(copy.copyFailed);
                  }
                }}
              >
                <Copy size={16} aria-hidden="true" />
                {copy.copy}
              </button>
              <details>
                <summary>{copy.whatsappText}</summary>
                <textarea
                  aria-label={copy.whatsappText}
                  readOnly
                  value={whatsapp.text}
                  rows={6}
                />
              </details>
            </div>
            <p className="confirmation-copy-status" role="status">{copyStatus}</p>
          </section>
        ) : null}
        {active && section === "reserve" && !confirmation ? (
          <div className="reserve-layout" data-form-open={formVisible} data-has-next-match={Boolean(nextMatch)}>
          {nextMatch && (
            <NextMatch
              booking={nextMatch}
              locale={locale}
              userId={profile.id}
              copy={copy}
              onNewBooking={formVisible ? undefined : startNewBooking}
            />
          )}
          {formVisible && <div className="reserve-primary"><section
            className="member-booking-section"
            aria-labelledby="new-booking-title"
          >
            <div className="booking-section-title">
              <div>
                <h2 id="new-booking-title" ref={bookingHeading} tabIndex={-1}>
                  <Plus size={24} aria-hidden="true" />
                  {portal.newBooking}
                </h2>
              </div>
              <p>
                {copy.opening}: {minuteLabel(settings.opening_minute)} –{" "}
                {minuteLabel(settings.closing_minute)}
                <br />
                {copy.horizon.replace(
                  "{days}",
                  String(settings.booking_horizon_days),
                )}
                <span className="booking-zone">{copy.zone}</span>
              </p>
            </div>
            <form onSubmit={book} className="booking-form" aria-busy={busy === "booking"}>
              <fieldset disabled={!ready || Boolean(busy)}>
                <div className="booking-step">
                  <h3>{portal.court}</h3>
                  <div className="court-options" role="group" aria-label={copy.court}>
                    {courts.map((court) => {
                      const { name, surface, decorativeLabel } = getCourtLabels(court, locale);
                      return (
                        <button
                          key={court.id}
                          type="button"
                          data-surface={court.surface}
                          disabled={court.status !== "active"}
                          aria-pressed={courtId === court.id}
                          onClick={() => selectCourt(court.id)}
                        >
                          <span>{name}</span>
                          <strong>{surface}</strong>
                          <span className="court-lines" aria-hidden="true" />
                          {decorativeLabel && <small className="court-number" aria-hidden="true">{decorativeLabel}</small>}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="booking-date-duration">
                  <div className="booking-step">
                    <h3 id="booking-date-heading">{portal.date}</h3>
                    <div className="quick-days" role="group" aria-labelledby="booking-date-heading">
                      {quickDays.map((date) => {
                        const value = date.toISODate()!;
                        return (
                          <button
                            type="button"
                            key={value}
                            aria-label={fullDate(date)}
                            aria-pressed={day === value}
                            onClick={() => selectDay(value)}
                          >
                            <span>{date.toFormat("ccc")}</span>
                            <strong>{shortDate(date)}</strong>
                          </button>
                        );
                      })}
                      {hasOtherDates && (
                        <BookingCalendar
                          locale={locale}
                          min={today}
                          max={maxDay}
                          selected={selectedDate}
                          triggerLabel={portal.otherDates}
                          selectedLabel={selectedOtherDay ? shortDate(selectedDate) : undefined}
                          onSelect={selectDay}
                        />
                      )}
                    </div>
                  </div>
                  <label className="booking-step">
                    {portal.duration}
                    <select
                      aria-label={copy.duration}
                      value={duration}
                      onChange={(event) => {
                        setDuration(Number(event.target.value));
                        setStartTime("");
                        setTimesOpen(true);
                      }}
                    >
                      <option value={60}>60 min</option>
                      <option value={90}>90 min</option>
                    </select>
                    <small>{duration / 30} × 30 min</small>
                  </label>
                </div>
                <div className="booking-step time-step">
                  <h3>{portal.time}</h3>
                  <BookingTimePicker
                    duration={duration}
                    slots={occupied === null ? null : slots}
                    value={validSlot ? startTime : ""}
                    onChange={setStartTime}
                    open={timesOpen}
                    onOpenChange={setTimesOpen}
                    locale={locale}
                    disabled={availabilityError}
                  />
                </div>
                <BookingParticipants locale={locale} mode={mode} setMode={setMode} participants={participants}
                  onChange={(players) => {
                    if (companion.member_id && players.some((player) => player.member_id === companion.member_id))
                      setCompanion({ kind: "member", name: "" });
                    setParticipants(players);
                  }}
                  name={profile.full_name} userId={profile.id}/>
                {validPlayers && !permission?.reason && (
                  <BookingCompanion locale={locale} value={companion} onChange={setCompanion}
                    excluded={[profile.id, ...participants.map((participant) => participant.member_id ?? "")]} />
                )}
                {permission && <BookingAccessNotice permission={permission} locale={locale} />}
                <div className="booking-summary"><div><strong>{courts.find(c=>c.id===courtId)?.name} · {duration} min · {t[mode]}</strong><p>{validSlot ? slots.find(s=>s.value===startTime)?.label.split(" (")[0] : copy.chooseTime}</p></div><span>{copy.free}</span></div>
                {availabilityError ? (
                  <p role="alert" className="form-error">
                    {copy.availabilityError}
                  </p>
                ) : occupied && !slots.length ? (
                  <p role="status" className="field-help">
                    {copy.noSlots}
                  </p>
                ) : null}
                {bookingError && <p className="form-error" role="alert">{bookingError}</p>}
                <div className="booking-form-actions">
                  <Button
                    type="submit"
                    disabled={
                      !validSlot || availabilityError || !validPlayers || Boolean(permission?.reason)
                    }
                  >
                    {busy === "booking" ? copy.bookingPending : copy.confirm}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setRefresh((value) => value + 1)}
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    {copy.refresh}
                  </Button>
                </div>
              </fieldset>
            </form>
          </section><CourtCare locale={locale}/></div>}
          <BookingRules locale={locale} />
          </div>
        ) : null}
        {section === "bookings" ? (
          <section
            className="member-reservations"
            aria-labelledby="reservations-title"
          >
            <h2 id="reservations-title">
              <CalendarDays size={24} aria-hidden="true" />
              {tab === "upcoming" ? copy.upcoming : copy.past}
            </h2>
            <div className="member-tabs" role="group" aria-label={copy.area}>
              <Button
                variant={tab === "upcoming" ? "default" : "outline"}
                aria-pressed={tab === "upcoming"}
                onClick={() => setTab("upcoming")}
              >
                {copy.upcoming}
              </Button>
              <Button
                variant={tab === "past" ? "default" : "outline"}
                aria-pressed={tab === "past"}
                onClick={() => setTab("past")}
              >
                {copy.past}
              </Button>
            </div>
            <div className="history-filters"><label>{t.filter}<input type="search" value={historySearch} onChange={e=>setHistorySearch(e.target.value)}/></label><label>{t.mode}<select value={historyFormat} onChange={e=>setHistoryFormat(e.target.value)}><option value="">{t.all}</option><option value="singles">{t.singles}</option><option value="doubles">{t.doubles}</option></select></label></div>
            {!shown.length ? (
              <p className="empty-bookings">{copy.empty}</p>
            ) : (
              <div className="booking-list">
                {shown.map((booking) => {
                  const formatted = formatBooking(booking, locale);
                  const share = getWhatsAppMessage(booking, locale);
                  return (
                    <article
                      className="booking-card"
                      key={booking.id}
                      data-testid={`booking-${booking.id}`}
                    >
                      <div>
                        <span className={`booking-badge ${booking.status}`}>
                          {booking.status === "confirmed"
                            ? copy.confirmed
                            : copy.cancelled}
                        </span>
                        <h3>{formatCourtName(booking.court_name, locale)}</h3>
                        <p>{formatted.date}</p>
                        <strong>{formatted.time}</strong>
                        <p>{booking.players}</p><p>{booking.match_format ? t[booking.match_format] : ""}{booking.participants?.some(p=>p.kind==="guest") ? ` · ${t.guest}` : ""}</p>
                        <span className="field-help">{copy.free}</span>
                      </div>
                      {tab === "upcoming" ? (
                        <div className="booking-card-actions">
                          <CalendarReminder
                            booking={booking}
                            userId={profile.id}
                            outlined
                          />
                          <a
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                            href={share.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle size={17} aria-hidden="true" />
                            {copy.share}
                          </a>
                          {booking.user_id === profile.id && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={Boolean(busy)}
                              onClick={() => cancel(booking)}
                            >
                              <IconX size={17} aria-hidden="true" />
                              {busy === booking.id ? copy.loading : copy.cancel}
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}
        {section === "members" &&
          profile.role === "admin" &&
          profile.member_active && <MembershipAdmin locale={locale} />}
        {section === "members" &&
        profile.role === "admin" &&
        profile.member_active ? (
          <section className="member-approval" aria-labelledby="approval-title">
            <h2 id="approval-title">{copy.admin}</h2>
            <p>{copy.approvalHelp}</p>
            {!members.length ? (
              <p className="empty-bookings">{copy.noMembers}</p>
            ) : (
              <ul>
                {members.map((member) => (
                  <li key={member.id}>
                    <div>
                      <strong>{member.full_name}</strong>
                      <p>{member.email}</p>
                      <span className="field-help">
                        {member.role === "admin"
                          ? copy.adminRole
                          : member.member_active
                            ? copy.active
                            : copy.inactive}
                      </span>
                    </div>
                    {member.role !== "admin" ? (
                      <div className="booking-card-actions">
                        <Button
                          variant="outline"
                          disabled={!ready || Boolean(busy)}
                          onClick={() => changeMember(member)}
                        >
                          {busy === member.id
                            ? copy.loading
                            : member.member_active
                              ? copy.deactivate
                              : copy.activate}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={!ready || Boolean(busy)}
                          onClick={() => changeMember(member, true)}
                        >
                          {copy.grantAdmin}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
