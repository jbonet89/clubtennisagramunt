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
