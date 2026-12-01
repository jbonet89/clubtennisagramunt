"use client";

import Image from "next/image";
import { useState } from "react";
import { IconChevronDown, IconMenu2 as Menu, IconX as X } from "@tabler/icons-react";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { Button, buttonVariants } from "@/components/ui/button";

type Labels = {
  skip: string;
  courts: string;
  club: string;
  history: string;
  contact: string;
  events: string;
  rates: string;
  join: string;
  language: string;
  open: string;
  close: string;
  home: string;
  access: string;
};

const languageNames = { ca: "Català", es: "Castellano", en: "English" } satisfies Record<Locale, string>;

export function SiteHeader({
  locale,
  labels,
}: {
  locale: Locale;
  labels: Labels;
}) {
  const [open, setOpen] = useState(false);
  const links = [
    ["courts", labels.courts],
    ["club", labels.club],
    ["history", labels.history],
    ["events", labels.events],
    ["tarifes", labels.rates],
  ];
  return (
    <>
      <a className="skip-link" href="#main">
        {labels.skip}
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" aria-label={labels.home} className="brand">
            <Image
              src="/images/club-logo.jpg"
              alt=""
              width={585}
              height={270}
              priority
            />
            <span>
              CLUB TENNIS
              <br />
              <strong>AGRAMUNT</strong>
            </span>
          </Link>
          <nav className="desktop-nav" aria-label="Club">
            {links.map(([id, label]) => (
              <a key={id} href={`#${id}`}>
                {label}
              </a>
            ))}
          </nav>
          <Button
            variant="outline"
            size="icon"
            className="menu-toggle"
            aria-label={open ? labels.close : labels.open}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen(!open)}
          >
            {open ? (
              <X size={19} aria-hidden="true" />
            ) : (
              <Menu size={19} aria-hidden="true" />
            )}
          </Button>
          <div className="header-actions">
            <details
              className="language-picker"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary aria-label={`${labels.language}: ${languageNames[locale]}`}>
                <Image src={`/images/flags/${locale}.svg`} alt="" width={18} height={12} loading="eager" />
                <span lang={locale}>{languageNames[locale]}</span>
                <IconChevronDown size={14} aria-hidden="true" />
              </summary>
              <ul>
                {routing.locales.map((language) => (
                  <li key={language}>
                    <a
                      href={`/${language}`}
                      lang={language}
                      hrefLang={language}
                      aria-current={locale === language ? "page" : undefined}
                    >
                      <Image src={`/images/flags/${language}.svg`} alt="" width={18} height={12} loading="eager" />
                      {languageNames[language]}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
            <Link className={buttonVariants({ variant: "outline", size: "sm", className: "header-access" })} href="/socis">
              {labels.access}
            </Link>
            <Link
              className={buttonVariants({ variant: "white", size: "sm", className: "header-join" })}
              href={{ pathname: "/acces", query: { mode: "signup" } }}
            >
              {labels.join}
            </Link>
          </div>
        </div>
        {open ? (
          <nav
            id="mobile-menu"
            className="mobile-menu"
            aria-label="Club mobile"
          >
            {[...links, ["contact", labels.contact]].map(([id, label]) => (
              <a key={id} href={`#${id}`} onClick={() => setOpen(false)}>
                {label}
              </a>
            ))}
          </nav>
        ) : null}
      </header>
    </>
  );
}
