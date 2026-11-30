import { clubToday } from "./bookings";

export const ageBasedCategories = ["kids", "junior", "adult", "retired"] as const;
export const specialCategories = ["supporter", "friend"] as const;
export const membershipCategories = [...ageBasedCategories, ...specialCategories] as const;
export type MembershipCategory = (typeof membershipCategories)[number];

export const membershipFeeDefaults = {
  kids_fee_cents: 1200,
  junior_fee_cents: 3500,
  adult_fee_cents: 6500,
  retired_fee_cents: 3500,
  supporter_fee_cents: 4500,
  friend_fee_cents: 1500,
};
export type MembershipFees = typeof membershipFeeDefaults;
export const membershipFeeColumns = membershipCategories.map((category) => `${category}_fee_cents` as const);

export function isMembershipCategory(value: unknown): value is MembershipCategory {
  return membershipCategories.some((category) => category === value);
}

export function membershipAge(birthDate: string, today = clubToday()) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(birthDate) || birthDate < "0001-01-01" || birthDate > today)
    return null;
  const parsed = new Date(birthDate);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate)
    return null;
  return Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4))
    - Number(today.slice(5) < birthDate.slice(5));
}

export function categoryForAge(age: number) {
  if (age < 12) return "kids";
  if (age < 18) return "junior";
  if (age <= 65) return "adult";
  return "retired";
}

export function tariffApplies(category: MembershipCategory, age: number) {
  return category === "supporter" || category === "friend" || category === categoryForAge(age);
}

export function membershipFee(settings: MembershipFees, category: MembershipCategory) {
  return settings[`${category}_fee_cents`];
}

export type MembershipSettings = MembershipFees & {
  id: boolean;
  season: string;
  bank_name: string;
  iban: string;
  whatsapp: string;
  form_url: string;
  note: string;
  updated_at: string;
};
export type MembershipApplication = {
  id: string;
  user_id: string;
  category: MembershipCategory;
  birth_date: string | null;
  phone: string;
  payment_method: "transfer" | "direct_debit";
  fee_cents: number;
  season: string;
  document_path: string;
  receipt_path: string | null;
  status: "submitted" | "approved" | "changes_requested";
  review_note: string;
  submitted_at: string;
  applicant?: { full_name: string; email: string };
};
export function validIban(value: string) {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(value)) return false;
  const expanded = (value.slice(4) + value.slice(0, 4)).replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  );
  let remainder = 0;
  for (const digit of expanded)
    remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}
export function membershipMoney(cents: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
