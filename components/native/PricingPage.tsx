// Pricing page: Free and Premium side by side, the comparison table, why the
// paid plan exists and the billing FAQ. The site launches free first, so the
// paid plans are described and marked "Coming soon": no checkout control and
// nothing to buy today.
import { Section, Closing, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { RichText } from "./RichText";

type PricingCopy = {
  lastUpdated?: string;
  title: string; description: string; h1: string; heroText: string;
  ctas: Array<{ label: string; href: string; primary?: boolean }>;
  sections: Array<{
    id?: string; title?: string; body?: string;
    items?: Array<string | { title?: string; body?: string }>;
    table?: { caption?: string; columns: string[]; rows: string[][] };
  }>;
  faq?: Array<{ question: string; answer: string }>;
};

// Price figures and terms beside the plan names, from the billing contract
// the checkout charges: Free $0; Pro $3 for the first month (new customers,
// one time), then $6/month; Pro yearly $60/year, which is $5 a month and
// saves 17% against twelve monthly payments; 30-Day Pass $12 once.
const PLAN_PRICES: Record<string, { figure: string; unit: string; terms?: string }> = {
  free: { figure: "$0", unit: "forever" },
  monthly: { figure: "$3", unit: "first month", terms: "Then $6/month · new customers, one time" },
  yearly: { figure: "$5", unit: "per month", terms: "Billed $60 yearly · save 17%" },
  pass: { figure: "$12", unit: "once", terms: "300 minutes over 30 days, no renewal" },
};

// The approved items open with the plan name, an en-dash, and the price lead:
// "Free – $0", "Pro – $3 your first month, then $6/month".
const FREE_MARK = "Free – ";

function planKind(item: string): "free" | "monthly" | "yearly" | "pass" | "other" {
  if (item.startsWith(FREE_MARK)) return "free";
  if (/^30-Day Pass/.test(item)) return "pass";
  if (/yearly/i.test(item)) return "yearly";
  if (/monthly/i.test(item)) return "monthly";
  return "other";
}

// The name and period lead, the rest of the sentence is the card body.
function parsePlan(item: string): { name: string; period: string; body: string } {
  if (item.startsWith(FREE_MARK)) {
    return { name: "Free", period: "", body: item.slice(FREE_MARK.length) };
  }
  const dash = item.indexOf(" – ");
  const name = dash > 0 ? item.slice(0, dash) : item;
  const period = dash > 0 ? item.slice(dash + 3) : "";
  return { name, period, body: "" };
}

function PlanCard({ item, comingSoon }: { item: string; comingSoon: string }) {
  const kind = planKind(item);
  const price = PLAN_PRICES[kind];
  const { name, period, body } = parsePlan(item);
  const featured = kind === "yearly";
  return (
    <article className={featured ? "plan-card plan-card--featured" : "plan-card"}>
      {featured ? <p className="plan-flag">{comingSoon === "" ? null : "Recommended"}</p> : null}
      <h3 className="plan-name">{name}</h3>
      {period ? <p className="plan-period">{period}</p> : null}
      {price ? (
        <p className="plan-price">
          <span className="plan-price-figure">{price.figure}</span>{" "}
          <span className="plan-price-unit">{price.unit}</span>
        </p>
      ) : null}
      {price?.terms ? <p className="plan-terms">{price.terms}</p> : null}
      {body ? <p className="plan-body">{body}</p> : null}
      {kind !== "free" ? <p className="plan-soon">{comingSoon}</p> : null}
    </article>
  );
}

export default function PricingPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as PricingCopy;
  const t = uiStringsFor(config.language);
  const cta = c.ctas[0];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Section id="pricing-top" level={1} title={c.h1} lead={c.heroText} />
        {c.sections.map((s, si) => {
          if (s.id === "plans") {
            return (
              <Section key={s.id ?? si} id={s.id} title={s.title}>
                <div className="plan-cards">
                  {(s.items ?? [])
                    .filter((item): item is string => typeof item === "string")
                    .map((item, i) => (
                      <PlanCard key={i} item={item} comingSoon={t.comingSoon} />
                    ))}
                </div>
              </Section>
            );
          }
          if (s.id === "free-vs-premium") {
            return (
              <Section key={s.id ?? si} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined}>
                {s.table ? (
                  <figure className="plan-table">
                    <div className="table-wrap">
                      <table>
                        {s.table.caption ? <caption>{s.table.caption}</caption> : null}
                        <thead>
                          <tr>{s.table.columns.map((col) => <th key={col} scope="col">{col}</th>)}</tr>
                        </thead>
                        <tbody>
                          {s.table.rows.map((row, i) => (
                            <tr key={i}>
                              {row.map((cell, j) =>
                                j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </figure>
                ) : null}
              </Section>
            );
          }
          if (s.id === "trust") {
            return (
              <Section key={s.id ?? si} id={s.id} title={s.title} band>
                <p><RichText text={s.body ?? ""} /></p>
              </Section>
            );
          }
          return (
            <Section key={s.id ?? si} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined} />
          );
        })}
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
        <Closing
          id="closing"
          title={cta?.label ?? t.openFreeTuner}
          line={c.description}
          action={<a className="btn btn-primary" href={cta?.href ?? "/"}>{cta?.label ?? t.openFreeTuner}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
