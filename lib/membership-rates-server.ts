import "server-only";
import { membershipFeeColumns, membershipFeeDefaults, type MembershipFees } from "./membership";

export async function getPublicMembershipFees(): Promise<MembershipFees> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return membershipFeeDefaults;

  try {
    const endpoint = new URL("/rest/v1/membership_settings", url);
    endpoint.searchParams.set("select", membershipFeeColumns.join(","));
    const response = await fetch(endpoint, {
      headers: { apikey: key },
      next: { revalidate: 60, tags: ["membership-fees"] },
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const [fees] = await response.json() as MembershipFees[];
      if (fees && membershipFeeColumns.every((column) => Number.isInteger(fees[column])))
        return fees;
    }
  } catch {
    // Keep the landing available using the announced rates.
  }
  return membershipFeeDefaults;
}
