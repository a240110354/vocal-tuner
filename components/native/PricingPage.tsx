// Pricing: three plan cards with the monthly/annual billing toggle, the
// comparison table, the payments note and the billing FAQ. The site is
// free-first (publicSalesAllowed=false in lib/site-config.json), so the plans
// are described with the contract's real numbers and no checkout control is
// shown. The cards' figures are the contract's own numbers; the approved
// bodies from content/pricing.json sit under them.
import { Section, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { RichText } from "./RichText";
import BillingPlans, { type BillingCard } from "./BillingPlans";

type PricingTable = {
  caption?: string;
  columns: string[];
  lastCheckedAt?: string;
  rows: Array<{ cells: string[]; recordKey?: string }>;
};

type PricingCopy = {
  lastUpdated?: string;
  title: string; description: string; h1: string; heroText: string;
  ctas: Array<{ label: string; href: string; primary?: boolean; action?: string }>;
  sections: Array<{
    id?: string; title?: string; body?: string;
    items?: Array<{ title?: string; body?: string }>;
    table?: PricingTable;
  }>;
  faq?: Array<{ question: string; answer: string }>;
};

// The pricing contract's numbers, exactly as content/pricing.json states them:
// Free $0; Singer $7.99/mo or $5.75/mo billed $69 yearly (save 28% — $26.88 of
// $95.88); Teacher $19/mo or $15/mo billed $180 yearly (save 21% — $48 of $228).
const CARDS: BillingCard[] = [
  {
    id: "free", name: "Free", free: true,
    monthly: { figure: "$0", unit: "forever", terms: "No account needed" },
    yearly: { figure: "$0", unit: "forever", terms: "No account needed" },
    blurb: "",
  },
  {
    id: "singer", name: "Singer",
    monthly: { figure: "$7.99", unit: "/mo", terms: "Billed monthly" },
    yearly: { figure: "$5.75", unit: "/mo", terms: "Billed $69 yearly · save 28%", save: "Save $26.88 a year compared to monthly" },
    blurb: "",
  },
  {
    id: "teacher", name: "Teacher",
    monthly: { figure: "$19", unit: "/mo", terms: "Billed monthly" },
    yearly: { figure: "$15", unit: "/mo", terms: "Billed $180 yearly · save 21%", save: "Save $48 a year compared to monthly" },
    blurb: "",
  },
];

// On a phone the comparison table restacks as one labelled row card per plan.
function CompareCards({ table }: { table: PricingTable }) {
  return (
    <div className="compare-cards">
      {table.columns.slice(1).map((plan, pi) => (
        <article key={plan} className="compare-card">
          <h3>{plan}</h3>
          <dl>
            {table.rows.map((row) => (
              <div className="compare-row" key={row.cells[0]}>
                <dt>{row.cells[0]}</dt>
                <dd>{row.cells[pi + 1]}</dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
    </div>
  );
}

export default function PricingPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as PricingCopy;
  const t = uiStringsFor(config.language);
  const plansSection = c.sections.find((s) => s.id === "plans");
  const compare = c.sections.find((s) => s.id === "compare");
  const trust = c.sections.find((s) => s.id === "trust");
  const other = c.sections.filter((s) => s !== plansSection && s !== compare && s !== trust);
  const items = plansSection?.items ?? [];
  const cards = CARDS.map((card, i) => ({ ...card, blurb: items[i]?.body ?? card.blurb }));
  // The one real action is the free path (the approved non-checkout cta); the
  // four checkout ctas stay unrendered while sales are paused.
  const freeCta = c.ctas.find((cta) => !cta.action) ?? c.ctas[0];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Section id="pricing-top" level={1} title={c.h1} lead={c.heroText} />
        <Section
          id="plans"
          title={plansSection?.title}
          lead={plansSection?.body ? <RichText text={plansSection.body} /> : undefined}
        >
          <BillingPlans
            cards={cards}
            strings={{
              monthly: t.billingMonthly,
              yearly: t.billingYearly,
              groupLabel: t.billingGroupLabel,
              recommended: t.planRecommended,
              comingSoon: t.comingSoon,
              freeCta: freeCta?.label ?? t.openFreeTuner,
              freeHref: freeCta?.href ?? "/",
            }}
          />
        </Section>
        {compare ? (
          <Section
            id="compare"
            title={compare.title}
            lead={compare.body ? <RichText text={compare.body} /> : undefined}
          >
            {compare.table ? (
              <>
                <div className="table-wrap compare-table-wrap">
                  <table>
                    {compare.table.caption ? <caption>{compare.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        {compare.table.columns.map((col) => (
                          <th key={col} scope="col">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {compare.table.rows.map((row, i) => (
                        <tr key={row.recordKey ?? i}>
                          {row.cells.map((cell, j) =>
                            j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <CompareCards table={compare.table} />
                {compare.table.lastCheckedAt ? (
                  <p className="table-checked">
                    Prices checked <time dateTime={compare.table.lastCheckedAt}>{compare.table.lastCheckedAt}</time>
                  </p>
                ) : null}
              </>
            ) : null}
          </Section>
        ) : null}
        {trust ? (
          <Section id="trust" title={trust.title}>
            <p><RichText text={trust.body ?? ""} /></p>
          </Section>
        ) : null}
        {other.map((s, i) => (
          <Section
            key={s.id ?? i}
            id={s.id ?? `section-${i}`}
            title={s.title}
            lead={s.body ? <RichText text={s.body} /> : undefined}
          />
        ))}
        {c.faq && c.faq.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq
              items={c.faq.map((q) => ({
                question: q.question,
                answer: <RichText text={q.answer} />,
                key: q.question,
              }))}
            />
          </Section>
        ) : null}
        {c.lastUpdated ? (
          <p className="page-updated">
            Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
