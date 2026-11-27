export const adminSections = {
  resum: "Resum", socis: "Socis", families: "Famílies",
  convidats: "Jugadors convidats", esdeveniments: "Esdeveniments", permisos: "Permisos",
} as const;
export type AdminSection = keyof typeof adminSections | "documents" | "quotes";
export const adminTables = {socis:"club_members", families:"club_families", quotes:"club_dues"} as const;

export type AdminTab = keyof typeof adminSections;

export function getAdminTab(value: unknown): AdminTab {
  return typeof value === "string" && Object.hasOwn(adminSections, value)
    ? (value as AdminTab)
    : "resum";
}

export type MemberReturnSection = "reserve" | "bookings" | "matches" | "account" | "more";

export function getMemberReturn(value: unknown): MemberReturnSection {
  return value === "bookings" || value === "matches" || value === "account" || value === "more"
    ? value
    : "reserve";
}

export function adminPortalHref(tab: AdminTab = "resum", returnSection: MemberReturnSection = "reserve") {
  const query = new URLSearchParams({ section: "administration" });
  if (tab !== "resum") query.set("tab", tab);
  if (returnSection !== "reserve") query.set("from", returnSection);
  return "/socis?" + query;
}
