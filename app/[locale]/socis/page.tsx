import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getMemberCopy } from "@/messages/members";
import { accountTabs } from "@/messages/account";
import { getMemberSession } from "@/lib/member-server";
import { canSendPushTest, webPushConfig } from "@/lib/web-push-server";
import { adminPortalHref, getAdminTab, getMemberReturn } from "@/lib/admin";
import { MemberShell } from "@/components/member-shell";
import { BookingDashboard } from "@/components/booking-dashboard";
import { clubToday, type Booking, type BookingPermission, type ClubSettings, type Court, type Profile } from "@/lib/bookings";
import type {
  MembershipSettings,
  MembershipApplication,
} from "@/lib/membership";
import { isMembershipCategory } from "@/lib/membership";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "CTA · Socis / Socios / Members",
  robots: { index: false, follow: false },
};
export default async function MemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ section?: string; tab?: string; from?: string; booking?: string; tariff?: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const { supabase, profile, preferredTariff } = await getMemberSession();
  if (!profile) redirect(`/${locale}/acces`);
  const { section: requested, tab, from, booking, tariff } = await searchParams;
  const active =
    profile.member_active && ["member", "admin"].includes(profile.role);
  const isAdmin = profile.role === "admin" && profile.member_active;
  if (requested === "more") redirect(`/${locale}/socis?section=${active ? "bookings" : "account"}`);
  if(requested === "members" && isAdmin) redirect(`/${locale}/socis?section=administration`);
  const section = !active
    ? "account"
    : requested === "matches" ||
        requested === "account" ||
        requested === "bookings"
      ? requested
      : (requested === "members" || requested === "administration") && isAdmin
        ? requested
        : active
          ? "reserve"
          : "account";
  if (requested && requested !== section)
    redirect(`/${locale}/socis?section=${section}`);
  const [courts, settings, saved, members, membershipSettings, application, permission] =
    await Promise.all([
      supabase.from("courts").select("id,name,surface,status").order("name"),
      supabase
        .from("club_settings")
        .select("opening_minute,closing_minute,booking_horizon_days")
        .single(),
      supabase
        .rpc("my_member_bookings")
        .select("id,user_id,court_id,players,start_time,end_time,status,payment_status,match_format,participants")
        .order("start_time", { ascending: false })
        .limit(100),
      isAdmin && section === "members"
        ? supabase
            .from("profiles")
            .select("id,full_name,email,role,member_active")
            .order("created_at", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [], error: null }),
      !active
        ? supabase.from("membership_settings").select("*").single()
        : Promise.resolve({ data: null, error: null }),
      !active
        ? supabase
            .from("membership_applications")
            .select("*")
            .eq("user_id", profile.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      active && section === "account" && !tab
        ? supabase.rpc("my_booking_permission", { p_day: clubToday() })
        : Promise.resolve({ data: null, error: null }),
    ]);
  if (
    courts.error ||
    settings.error ||
    saved.error ||
    members.error ||
    membershipSettings.error ||
    application.error ||
    permission.error
  )
    throw new Error("Unable to load member area");
  const courtList = courts.data as Court[];
  const bookings = (saved.data as Omit<Booking, "court_name">[]).map(
    (booking) => ({
      ...booking,
      court_name:
        courtList.find((court) => court.id === booking.court_id)?.name ?? "",
    }),
  );
  const copy = getMemberCopy(locale);
  const notifications = section === "account" && (!active || tab === "notifications") ? {
    publicKey: webPushConfig()?.vapidDetails.publicKey,
    canTest: await canSendPushTest(supabase, profile),
  } : undefined;
  const administration =
    section === "administration"
      ? { tab: getAdminTab(tab), returnSection: getMemberReturn(from) }
      : undefined;
  const accountTab = section === "account" && active
    ? accountTabs.find((value) => value === tab)
    : undefined;
  const memberHref = administration
    ? adminPortalHref(administration.tab, administration.returnSection)
    : "/socis?section=" + section + (accountTab ? "&tab=" + accountTab : "");
  return (
    <MemberShell
      locale={locale}
      section="socis"
      memberHref={memberHref}
      memberName={profile.full_name}
      copy={copy}
    >
      <BookingDashboard
        section={section}
        resultBookingId={section === "matches" && typeof booking === "string" ? booking : undefined}
        accountTab={accountTab}
        administration={administration}
        locale={locale}
        copy={copy}
        profile={profile}
        notifications={notifications}
        courts={courtList}
        settings={settings.data as ClubSettings}
        initialBookings={bookings}
        initialMembers={members.data as Profile[]}
        currentPermission={permission.data as BookingPermission | undefined}
        membership={
          membershipSettings.data
            ? {
                settings: membershipSettings.data as MembershipSettings,
                application: application.data as MembershipApplication | null,
                preferredTariff: isMembershipCategory(tariff) ? tariff : preferredTariff,
              }
            : undefined
        }
      />
    </MemberShell>
  );
}
