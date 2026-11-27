"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { IconDownload } from "@tabler/icons-react";
import { memberPwaNames } from "@/lib/member-pwa";
import type { Locale } from "@/i18n/routing";

type InstallPrompt = Event & { prompt(): Promise<unknown> };

const copy = {
  ca: {
    install: "Instal·la l’app",
    apple: "A Safari, toca Compartir i tria «Afegeix a la pantalla d’inici». Si veus l’opció «Obre com a app web», deixa-la activada.",
  },
  es: {
    install: "Instala la app",
    apple: "En Safari, toca Compartir y elige «Añadir a pantalla de inicio». Si ves la opción «Abrir como app web», déjala activada.",
  },
  en: {
    install: "Install the app",
    apple: "In Safari, tap Share and choose “Add to Home Screen”. If you see “Open as Web App”, leave it on.",
  },
};

export function MemberInstall({ locale }: { locale: Locale }) {
  // Browsers only discover the manifest when its link is in the document head.
  const [head, setHead] = useState<HTMLElement>();
  useEffect(() => setHead(document.head), []);

  return (
    <>
      {head && createPortal(
        <>
          <link rel="manifest" href={`/${locale}/portal.webmanifest`} />
          <link rel="apple-touch-icon" href="/pwa/cta-192.png" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-title" content={memberPwaNames[locale]} />
        </>,
        head,
      )}
      <InstallButton locale={locale} />
    </>
  );
}

function InstallButton({ locale }: { locale: Locale }) {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [showAppleHelp, setShowAppleHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  const t = copy[locale];

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone;
    setInstalled(Boolean(standalone));
    if (standalone) return;

    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setShowAppleHelp(appleMobile);

    function captureInstall(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function onInstalled() {
      setInstalled(true);
      setPrompt(undefined);
    }
    window.addEventListener("beforeinstallprompt", captureInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", captureInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/portal-sw.js").catch(() => {
        // Service worker availability does not affect normal portal access.
      });
    }
  }, []);

  if (installed || (!prompt && !showAppleHelp)) return null;

  const label = (
    <>
      <IconDownload size={18} aria-hidden="true" />
      <span>{t.install}</span>
    </>
  );

  if (prompt) {
    return (
      <div className="member-install">
        <button
          type="button"
          className="member-install-button"
          aria-label={t.install}
          title={t.install}
          onClick={() => {
            void prompt.prompt().catch(() => {});
            setPrompt(undefined);
          }}
        >
          {label}
        </button>
      </div>
    );
  }

  return (
    <details className="member-install">
      <summary className="member-install-button" aria-label={t.install} title={t.install}>
        {label}
      </summary>
      <p className="member-install-help">{t.apple}</p>
    </details>
  );
}
