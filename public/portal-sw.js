const connectionNotice = {
  ca: ["Sense connexió", "Connecta’t a Internet per accedir a l’àrea de socis."],
  es: ["Sin conexión", "Conéctate a Internet para acceder al área de socios."],
  en: ["You’re offline", "Connect to the internet to access the member area."],
};
const memberNotificationPath = /^\/(ca|es|en)\/socis(?:\?section=matches&booking=[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}&revision=\d+#match-result|\?section=bookings#booking-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})?$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (typeof message?.title !== "string" || typeof message.body !== "string" ||
      typeof message.url !== "string" ||
      !memberNotificationPath.test(message.url)) return;

  const tag = notificationTag(message.url);
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    icon: "/pwa/cta-192.png",
    ...(tag ? { tag } : {}),
    data: { url: message.url },
  }));
});

function notificationTag(path) {
  const booking = path.split("#booking-")[1];
  if (booking) return booking + ":reminder";
  if (path.includes("?")) return path.split("&revision=")[0];
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.url;
  if (typeof path !== "string" || !memberNotificationPath.test(path)) return;
  const target = new URL(path, self.location.origin);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).pathname === target.pathname);
    if (existing) {
      if (!target.search || existing.url === target.href) return existing.focus();
      const navigated = await existing.navigate(target.href).catch(() => null);
      if (navigated) return navigated.focus();
    }

    return self.clients.openWindow(target.href);
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  const route = /^\/(ca|es|en)\/(socis|acces)\/?$/.exec(url.pathname);
  if (url.origin !== self.location.origin || !route) return;

  // Always consult the server for session and permission checks.
  event.respondWith(fetch(event.request).catch(() => {
    const [, locale] = route;
    const [title, message] = connectionNotice[locale];
    return new Response(
      `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · CTA</title><style>body{margin:0;padding:2rem;font:1rem system-ui;background:#fbf9f3;color:#1b1c18}main{max-width:32rem;margin:12vh auto}h1{color:#001f9d}</style></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`,
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }));
});
