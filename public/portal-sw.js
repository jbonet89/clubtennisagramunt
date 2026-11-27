const connectionNotice = {
  ca: ["Sense connexió", "Connecta’t a Internet per accedir a l’àrea de socis."],
  es: ["Sin conexión", "Conéctate a Internet para acceder al área de socios."],
  en: ["You’re offline", "Connect to the internet to access the member area."],
};

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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
