import type { Metadata } from "next";
import Image from "next/image";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { IconArrowUp, IconMapPin as MapPin } from "@tabler/icons-react";
import { routing } from "@/i18n/routing";
import { SiteHeader } from "@/components/site-header";
import { CourtPhoto } from "@/components/court-photo";
import { Link } from "@/i18n/navigation";
import { UpcomingEvents } from "@/components/upcoming-events";
import { MembershipRates } from "@/components/membership-rates";
import { CourtSelector } from "@/components/court-selector";
import { buttonVariants } from "@/components/ui/button";

const origin = "https://clubtennisagramunt.vercel.app";
const clubEmail = "clubtennisagramunt1974@gmail.com";
const clubLocation = encodeURIComponent("Club Tennis Agramunt, Carretera de Cervera 10, Agramunt");
type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "meta" });
  const url = `${origin}/${locale}`;
  return {
    metadataBase: new URL(origin),
    title: t("title"),
    description: t("description"),
    alternates: {
      canonical: url,
      languages: {
        ca: `${origin}/ca`,
        es: `${origin}/es`,
        en: `${origin}/en`,
        "x-default": `${origin}/ca`,
      },
    },
    openGraph: {
      title: t("title"),
      description: t("description"),
      url,
      type: "website",
      siteName: "Club Tennis Agramunt",
      locale: { ca: "ca_ES", es: "es_ES", en: "en_GB" }[locale],
      images: [
        {
          url: "/images/club-logo.jpg",
          width: 585,
          height: 270,
          alt: "Club Tennis Agramunt",
        },
      ],
    },
    twitter: {
      card: "summary",
      title: t("title"),
      description: t("description"),
    },
  };
}

export default async function Home({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations();
  const nav = {
    skip: t("nav.skip"),
    courts: t("nav.courts"),
    club: t("nav.club"),
    history: t("nav.history"),
    contact: t("nav.contact"),
    events: t("nav.events"),
    rates: t("nav.rates"),
    join: t("nav.join"),
    language: t("nav.language"),
    open: t("nav.open"),
    close: t("nav.close"),
    home: t("nav.home"),
    access: t("nav.access"),
  };
  const courtLabels = {
    selector: t("courts.selector"),
    clay: t("courts.clay"),
    quick: t("courts.quick"),
    clayTag: t("courts.clayTag"),
    quickTag: t("courts.quickTag"),
    clayTitle: t("courts.clayTitle"),
    quickTitle: t("courts.quickTitle"),
    clayBody: t("courts.clayBody"),
    quickBody: t("courts.quickBody"),
    duration: t("courts.duration"),
    member: t("courts.member"),
    reserve: t("hero.primary"),
    notice: t("courts.notice"),
    illustration: t("courts.illustration"),
  };
  return (
    <>
      <SiteHeader locale={locale} labels={nav} />
      <main id="main">
        <section className="hero home-hero" aria-labelledby="welcome">
          <div className="hero-copy">
            <p className="hero-signature">{t("hero.eyebrow")}</p>
            <h1 id="welcome">
              {t("hero.title1")}
              <br />
              <span>{t("hero.title2")}</span>
            </h1>
            <p className="hero-intro">{t("hero.intro")}</p>
            <div className="hero-links">
              <Link
                className={buttonVariants()}
                href="/socis"
              >
                {t("hero.primary")}
              </Link>
              <a className={buttonVariants({ variant: "white" })} href="#tarifes">
                {nav.join}
              </a>
            </div>
          </div>
          <div className="hero-visual">
            <CourtPhoto surface="quick" alt={t("courts.quickTag")} priority />
          </div>
        </section>
        <section
          id="courts"
          className="section courts-section"
          aria-labelledby="courts-title"
        >
          <div className="section-heading">
            <div>
              <h2 id="courts-title">{t("courts.title")}</h2>
            </div>
            <p className="section-intro">{t("courts.intro")}</p>
          </div>
          <CourtSelector labels={courtLabels} />
        </section>
        <div className="home-story">
          <section
            id="club"
            className="club-section section"
            aria-labelledby="club-title"
          >
            <div className="club-copy">
              <h2 id="club-title">{t("club.title")}</h2>
              <p>{t("club.body")}</p>
              <ul className="club-details">
                <li>
                  <MapPin size={18} aria-hidden="true" />
                  {t("club.location")}
                </li>
                <li>{t("club.surface")}</li>
                <li>{t("club.community")}</li>
              </ul>
            </div>
            <figure className="club-photo">
              <div className="archive-photo">
                <Image
                  src="/images/club-archive.jpg"
                  alt={t("club.photo")}
                  fill
                  sizes="(max-width: 800px) 100vw, 45vw"
                />
              </div>
              <figcaption>
                {t("club.photo")}
              </figcaption>
            </figure>
          </section>
          <section
            id="history"
            className="section history-section"
            aria-labelledby="history-title"
          >
            <div className="history-heading">
              <h2 id="history-title">{t("history.title")}</h2>
            </div>
            <ol className="timeline">
              {(
                [
                  ["1974", "first"],
                  ["2018", "second"],
                  [t("history.thirdYear"), "third"],
                ] as const
              ).map(([year, key]) => (
                <li key={key}>
                  <span className="timeline-dot" />
                  <p className="timeline-year">{year}</p>
                  <h3>{t(`history.${key}Title`)}</h3>
                  <p>{t(`history.${key}Body`)}</p>
                </li>
              ))}
            </ol>
          </section>
          <UpcomingEvents locale={locale} />
        </div>
        <section id="contact" className="membership-section" aria-labelledby="contact-title">
          <div className="membership-welcome">
            <div className="section membership-welcome-inner">
              <h2 id="contact-title">{t("contact.title")}</h2>
              <div className="membership-welcome-copy">
                <p>{t("contact.body")}</p>
                <a className={buttonVariants({ variant: "white" })} href="#tarifes">
                  {nav.join}
                </a>
              </div>
            </div>
          </div>
          <MembershipRates locale={locale} join={nav.join} />
        </section>

        <section id="ubicacio" className="location-section" aria-labelledby="location-title">
          <div className="section location-inner">
            <h2 id="location-title">{t("contact.locationTitle")}</h2>
            <div className="location-layout">
              <iframe
                className="club-map"
                src={`https://www.google.com/maps?q=${clubLocation}&t=k&z=17&hl=${locale}&output=embed`}
                title={t("contact.mapTitle")}
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
              <div className="location-info">
                <h3>{t("contact.directions")}</h3>
                <address>
                  <MapPin size={20} aria-hidden="true" />
                  {t("contact.address")}
                </address>
                <a
                  className={buttonVariants()}
                  href={`https://www.google.com/maps/dir/?api=1&destination=${clubLocation}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Maps
                </a>
                <a className="location-email" href={`mailto:${clubEmail}`}>
                  {clubEmail}
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div>
          <strong>CLUB TENNIS AGRAMUNT</strong>
          <p>{t("footer.tagline")}</p>
        </div>
        <span>
          © {new Date().getUTCFullYear()} {t("footer.copyright")}
        </span>
        <a href="#main">{t("footer.back")} <IconArrowUp size={16} aria-hidden="true"/></a>
      </footer>
    </>
  );
}
