import { IconChevronDown } from "@tabler/icons-react";
import type { Locale } from "@/i18n/routing";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { ageBasedCategories, membershipFee, membershipMoney, specialCategories, type MembershipCategory } from "@/lib/membership";
import { getPublicMembershipFees } from "@/lib/membership-rates-server";
import { membershipCopy } from "@/messages/membership";
import { rateCopy } from "@/messages/rates";

export async function MembershipRates({ locale, join }: { locale: Locale; join: string }) {
  const rates = await getPublicMembershipFees();
  const copy = rateCopy[locale];
  const names = membershipCopy(locale);

  function cards(categories: readonly MembershipCategory[]) {
    return (
      <ul className="rate-grid" role="list">
        {categories.map((category) => (
          <li key={category} className="rate-item">
            <h4>{names[category]}</h4>
            {copy[category].age && <p className="rate-age">{copy[category].age}</p>}
            <p className="rate-price">
              <strong>{membershipMoney(membershipFee(rates, category), locale)}</strong> {copy.annual}
            </p>
            <p className="rate-benefit">{copy[category].benefit}</p>
            <Link
              href={{ pathname: "/acces", query: { mode: "signup", tariff: category } }}
              className={buttonVariants({ variant: "white", className: "rate-link" })}
              aria-label={`${join} · ${copy.choose.replace("{name}", names[category])}`}
            >
              {join}
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section id="tarifes" className="section rates-section" aria-labelledby="rates-title">
      <h3 id="rates-title">{copy.title}</h3>
      {cards(ageBasedCategories)}
      <details className="rates-special">
        <summary>{copy.special} <IconChevronDown size={20} aria-hidden="true" /></summary>
        {cards(specialCategories)}
      </details>
    </section>
  );
}
