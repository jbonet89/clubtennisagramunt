"use client";

import { IconArrowLeft, IconBell, IconChevronRight, IconLock, IconUser } from "@tabler/icons-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { Profile } from "@/lib/bookings";
import { accountCopy, accountTabs, type AccountTab } from "@/messages/account";
import { bookingReminderMinutes, syncBookingReminder } from "@/lib/web-push-browser";
import type { MemberCopy } from "@/messages/members";
import { ChangePassword } from "./change-password";
import { MemberPush } from "./member-push";
import { Button } from "./ui/button";

const accountHref = "/socis?section=account";
const icons = { profile: IconUser, password: IconLock, notifications: IconBell };

export function MemberAccount({ profile, locale, copy, tab, notifications, children }: {
  profile: Profile;
  locale: Locale;
  copy: MemberCopy;
  tab?: AccountTab;
  notifications?: { publicKey?: string; canTest: boolean };
  children: ReactNode;
}) {
  const labels = accountCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  const previousTab = useRef(tab);

  useEffect(() => {
    if (previousTab.current !== tab) heading.current?.focus({ preventScroll: true });
    previousTab.current = tab;
  }, [tab]);

  return (
    <div className="member-account">
      {tab && (
        <Link className="account-back" href={accountHref}>
          <IconArrowLeft size={18} aria-hidden="true" />
          {labels.back}
        </Link>
      )}
      <h1 className="member-section-heading" ref={heading} tabIndex={-1}>
        {tab ? labels[tab] : copy.accountNav}
      </h1>
      {tab ? (
        <div className="account-panel">
          {tab === "profile" && <ProfileSettings key={profile.id} profile={profile} copy={copy} labels={labels} />}
          {tab === "password" && <ChangePassword locale={locale} copy={copy} />}
          {tab === "notifications" && (
            <>
              <NotificationSettings key={profile.id} userId={profile.id} labels={labels} error={copy.error}
                pushConfigured={Boolean(notifications?.publicKey)} />
              {notifications && <MemberPush key={profile.id} userId={profile.id} locale={locale} {...notifications} />}
            </>
          )}
        </div>
      ) : (
        <>
          <ul className="account-options">
            {accountTabs.map((item) => {
              const Icon = icons[item];
              return (
                <li key={item}>
                  <Link href={accountHref + "&tab=" + item}>
                    <Icon size={21} aria-hidden="true" />
                    <span>{labels[item]}</span>
                    <IconChevronRight size={17} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="account-actions">{children}</div>
        </>
      )}
    </div>
  );
}

type AccountCopy = (typeof accountCopy)[Locale];

function ProfileSettings({ profile, copy, labels }: {
  profile: Profile;
  copy: MemberCopy;
  labels: AccountCopy;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"saved" | "error">();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setStatus(undefined);
    try {
      const response = await fetch("/api/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "profile",
          full_name: fields.get("name"),
          phone: fields.get("phone"),
        }),
      });
      if (!response.ok) throw new Error();
      setStatus("saved");
      router.refresh();
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="account-form" onSubmit={save}>
      <label>
        {copy.name}
        <input name="name" autoComplete="name" defaultValue={profile.full_name} maxLength={100} required />
      </label>
      <label>
        {labels.phone}
        <input name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone ?? ""} maxLength={40} />
      </label>
      <dl className="account-email">
        <dt>{copy.email}</dt>
        <dd>{profile.email}</dd>
      </dl>
      <p className="account-help">{copy.active}</p>
      <Button type="submit" disabled={busy}>{busy ? copy.loading : labels.saveProfile}</Button>
      {status === "saved" && <p className="form-success" role="status">{labels.profileSaved}</p>}
      {status === "error" && <p className="form-error" role="alert">{copy.error}</p>}
    </form>
  );
}

function NotificationSettings({ userId, labels, error, pushConfigured }: {
  userId: string;
  labels: AccountCopy;
  error: string;
  pushConfigured: boolean;
}) {
  const [minutes, setMinutes] = useState("30");
  const [message, setMessage] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [saving, setSaving] = useState(false);
  const storageKey = "cta-reminder-" + userId;

  useEffect(() => {
    setMinutes(String(bookingReminderMinutes(userId)));
  }, [userId]);

  async function saveReminder(value: string) {
    setSaving(true);
    try {
      if (pushConfigured) await syncBookingReminder(Number(value));
      localStorage.setItem(storageKey, value);
      setMinutes(value);
      setStorageError(false);
      window.dispatchEvent(new Event("cta-reminder-change"));
    } catch {
      setStorageError(true);
    } finally {
      setSaving(false);
    }
  }

  async function requestNotifications() {
    if (!("Notification" in window)) {
      setMessage(labels.notificationsUnavailable);
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setMessage(permission === "granted" ? labels.notificationsGranted : labels.notificationsDenied);
    } catch {
      setMessage(labels.notificationsDenied);
    }
  }

  return (
    <div className="account-form">
      <label>
        {labels.reminder}
        <select value={minutes} disabled={saving} onChange={(event) => void saveReminder(event.target.value)} aria-describedby="account-reminder-help">
          <option value="0">{labels.off}</option>
          <option value="30">{labels.before(30)}</option>
          <option value="60">{labels.before(60)}</option>
        </select>
      </label>
      <p id="account-reminder-help" className="account-help">{labels.reminderHelp}</p>
      {storageError && <p className="form-error" role="alert">{error}</p>}
      {!pushConfigured && <Button variant="outline" onClick={requestNotifications}>{labels.allowNotifications}</Button>}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
