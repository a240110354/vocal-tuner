"use client";
// The pricing cards with the monthly/annual billing toggle. Sales are paused
// on this site (publicSalesAllowed=false in lib/site-config.json), so the paid
// plans carry no checkout: the cards describe the plans, and the toggle
// switches which billing period's price is shown. All words come from the
// page via uiStringsFor(language); the price figures are the contract's own
// numbers from content/pricing.json, passed in as data.
import { useState } from "react";
import { RichText } from "./RichText";

export type BillingView = { figure: string; unit: string; terms: string; save?: string };

export type BillingCard = {
  id: string;
  name: string;
  blurb: string;
  monthly: BillingView;
  yearly: BillingView;
  free?: boolean;
};

export type BillingStrings = {
  monthly: string;
  yearly: string;
  groupLabel: string;
  recommended: string;
  comingSoon: string;
  freeCta: string;
  freeHref: string;
};

// The contract's featured plan (Singer) is the highlighted card.
const FEATURED_ID = "singer";

export default function BillingPlans({ cards, strings }: { cards: BillingCard[]; strings: BillingStrings }) {
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");
  return (
    <div className="billing-plans">
      <div className="billing-toggle" role="group" aria-label={strings.groupLabel}>
        <button
          type="button"
          aria-pressed={billing === "monthly"}
          onClick={() => setBilling("monthly")}
        >
          {strings.monthly}
        </button>
        <button
          type="button"
          aria-pressed={billing === "yearly"}
          onClick={() => setBilling("yearly")}
        >
          {strings.yearly}
        </button>
      </div>
      <div className="plan-cards">
        {cards.map((card) => {
          const view = billing === "monthly" ? card.monthly : card.yearly;
          const featured = card.id === FEATURED_ID;
          return (
            <article key={card.id} className={featured ? "plan-card plan-card--featured" : "plan-card"}>
              <h3 className="plan-name">
                {card.name}
                {featured ? <span className="plan-flag">{strings.recommended}</span> : null}
              </h3>
              <p className="plan-price">
                <span className="plan-price-figure">{view.figure}</span>{" "}
                <span className="plan-price-unit">{view.unit}</span>
              </p>
              <p className="plan-terms">{view.terms}</p>
              {billing === "yearly" && view.save ? (
                <p className="plan-terms plan-terms--save">{view.save}</p>
              ) : null}
              <div className="plan-body">
                <RichText text={card.blurb} />
              </div>
              {card.free ? (
                <p className="plan-action">
                  <a className="btn btn-secondary" href={strings.freeHref}>
                    {strings.freeCta}
                  </a>
                </p>
              ) : (
                <p className="plan-soon">{strings.comingSoon}</p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
