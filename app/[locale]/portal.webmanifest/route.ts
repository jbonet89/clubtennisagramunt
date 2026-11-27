import type { MetadataRoute } from "next";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { memberPwaNames } from "@/lib/member-pwa";
import { getMemberCopy } from "@/messages/members";

const club = "Club Tennis Agramunt";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return new Response(null, { status: 404 });
  }

  const manifest: MetadataRoute.Manifest = {
    id: "/socis",
    name: `${club} · ${getMemberCopy(locale).area}`,
    short_name: memberPwaNames[locale],
    lang: locale,
    start_url: `/${locale}/socis`,
    scope: "/",
    display: "standalone",
    background_color: "#fbf9f3",
    theme_color: "#001f9d",
    icons: [
      { src: "/pwa/cta-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/cta-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/cta-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };

  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
