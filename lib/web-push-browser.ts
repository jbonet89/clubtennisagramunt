import type { PushError } from "@/messages/push";

export function webPushSupport() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  if (ios && !standalone) return "apple";
  if (!window.isSecureContext || !("serviceWorker" in navigator) ||
      !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return "supported";
}

export type PushResponse = {
  error?: PushError;
  enabled?: boolean;
  accepted?: number;
  expired?: number;
  failed?: number;
};

export async function pushRequest(path: string, data: object): Promise<PushResponse> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
  const result: PushResponse = await response.json();
  return response.ok ? result : { error: result.error ?? "error" };
}

export const subscriptionsPath = "/api/push/subscriptions";

export function bookingReminderMinutes(userId: string): 0 | 30 | 60 {
  try {
    const value = localStorage.getItem("cta-reminder-" + userId);
    if (value === "0") return 0;
    if (value === "60") return 60;
  } catch {
    // Keep the default on browsers that block local storage.
  }
  return 30;
}

export async function syncBookingReminder(reminderMinutes: number, onlyIfUnset = false) {
  if (webPushSupport() !== "supported" || Notification.permission !== "granted") return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  const { error } = await pushRequest(subscriptionsPath, {
    action: "reminder", endpoint: subscription.endpoint, reminderMinutes, onlyIfUnset,
  });
  if (error) throw new Error("Could not save booking push preference");
}

export async function removePushOnLogout() {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;

  await Promise.allSettled([
    pushRequest(subscriptionsPath, { action: "disable", endpoint: subscription.endpoint }),
    subscription.unsubscribe(),
  ]);
}
