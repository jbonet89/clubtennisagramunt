"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "./ui/button";
import { pushCopy, type PushError } from "@/messages/push";
import type { Locale } from "@/i18n/routing";
import { bookingReminderMinutes, pushRequest, subscriptionsPath, webPushSupport } from "@/lib/web-push-browser";

export function MemberPush({ locale, publicKey, canTest, userId }: {
  locale: Locale;
  userId: string;
  publicKey?: string;
  canTest: boolean;
}) {
  const t = pushCopy[locale];
  const [support, setSupport] = useState<ReturnType<typeof webPushSupport>>();
  const [enabled, setEnabled] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(true);
  const [deviceError, setDeviceError] = useState<PushError>();
  const [deviceMessage, setDeviceMessage] = useState("");
  const [email, setEmail] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [testError, setTestError] = useState<PushError>();
  const [testResult, setTestResult] = useState("");

  useEffect(() => {
    let current = true;
    const support = webPushSupport();
    setSupport(support);

    async function load() {
      if (support !== "supported" || !publicKey) return;
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) return;
      const result = await pushRequest(subscriptionsPath, {
        action: "status",
        endpoint: subscription.endpoint,
      });
      if (!current) return;
      setEnabled(Boolean(result.enabled));
      setDeviceError(result.error);
    }

    load().catch(() => {
      if (current) setDeviceError("error");
    }).finally(() => {
      if (current) setDeviceBusy(false);
    });
    return () => { current = false; };
  }, [publicKey]);

  async function changeDevice() {
    if (!publicKey) return;
    setDeviceBusy(true);
    setDeviceError(undefined);
    setDeviceMessage("");

    try {
      if (!enabled && await Notification.requestPermission() !== "granted") {
        setSupport(webPushSupport());
        if (Notification.permission !== "denied") setDeviceMessage(t.disabled);
        return;
      }

      await navigator.serviceWorker.register("/portal-sw.js");
      const { pushManager } = await navigator.serviceWorker.ready;
      let subscription = await pushManager.getSubscription();
      if (enabled) {
        if (subscription) {
          const { error } = await pushRequest(subscriptionsPath, {
            action: "disable",
            endpoint: subscription.endpoint,
          });
          if (error) {
            setDeviceError(error);
            return;
          }
          await subscription.unsubscribe().catch(() => {});
        }
        setEnabled(false);
        setDeviceMessage(t.disabled);
        return;
      }

      const applicationServerKey = Uint8Array.from(
        atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0),
      );
      if (subscription && subscription.options.applicationServerKey) {
        const currentKey = new Uint8Array(subscription.options.applicationServerKey);
        if (currentKey.length !== applicationServerKey.length ||
            currentKey.some((byte, index) => byte !== applicationServerKey[index])) {
          await subscription.unsubscribe();
          subscription = null;
        }
      }
      subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const { error } = await pushRequest(subscriptionsPath, {
        ...subscription.toJSON(),
        action: "enable",
        locale,
        reminderMinutes: bookingReminderMinutes(userId),
      });
      if (error) {
        setDeviceError(error);
        return;
      }
      setEnabled(true);
    } catch {
      setDeviceError("error");
    } finally {
      setDeviceBusy(false);
    }
  }

  async function sendTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTestBusy(true);
    setTestError(undefined);
    setTestResult("");
    try {
      const result = await pushRequest("/api/admin/push-test", { email });
      if (result.error) setTestError(result.error);
      else setTestResult(t.result(result.accepted ?? 0, result.failed ?? 0, result.expired ?? 0));
    } catch {
      setTestError("error");
    } finally {
      setTestBusy(false);
    }
  }

  return (
    <section className="member-push" aria-labelledby="member-push-title">
      <h2 id="member-push-title">{t.title}</h2>
      <p>{!publicKey ? t.errors.unconfigured : support && support !== "supported" ? t[support] :
        enabled ? t.enabled : t.instructions}</p>
      {publicKey && support === "supported" && (
        <Button variant="outline" onClick={changeDevice} disabled={deviceBusy}>
          {enabled ? t.disable : t.enable}
        </Button>
      )}
      <div role="status">{deviceError ? t.errors[deviceError] : deviceMessage}</div>

      {canTest && (
        <form className="member-push-form" onSubmit={sendTest}>
          <h3>{t.test}</h3>
          <label htmlFor="push-recipient">{t.recipient}</label>
          <input id="push-recipient" type="email" value={email} maxLength={254} required
            onChange={(event) => setEmail(event.target.value)} />
          <Button type="submit" disabled={testBusy || !publicKey || !email.trim()}>
            {testBusy ? t.sending : t.send}
          </Button>
          <div role="status">{testError ? t.errors[testError] : testResult}</div>
        </form>
      )}
    </section>
  );
}
