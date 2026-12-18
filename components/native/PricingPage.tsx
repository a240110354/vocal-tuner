// Pricing page: the free tool and the Practice plan side by side, the
// comparison table, and the billing FAQ. The site launches free first, so the
// paid plan is described and marked "Coming soon": no checkout control, no
// sign-in, nothing to buy today.
import { Container, Section, Cards, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { RichText } from "./RichText";

type PricingCopy = {
  lastUpdated: string;
  title: string; description: string; h1: string; heroText: string;
  ctas: Array<{ label: string; href: string }>;
  sections: Array<{
    id?: string; title?: string; body?: string;
    items?: Array<{ title?: string; body?: string }>;
    table?: {
      caption?: string; columns: string[];
      rows: Array<{ cells: string[] }>; lastCheckedAt?: string;
    };
  }>;
  faq?: Array<{ question: string; answer: string }>;
};

export default function PricingPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as PricingCopy;
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Section id="pricing-top" level={1} title={c.h1} lead={c.heroText} />
        {c.sections.map((s, si) => (
          <Section key={s.id ?? si} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined}>
            {s.items ? (
              <Cards>
                {s.items.map((item, i) => {
                  const paid = /Practice/.test(item.title ?? "");
                  return (
                    <article className="info-card plan-card" key={item.title ?? i}>
                      {item.title ? <h3>{item.title}</h3> : null}
                      {item.body ? <p><RichText text={item.body} /></p> : null}
                      {paid ? (
                        <p className="coming-soon">{t.comingSoon}</p>
                      ) : (
                        <a className="btn btn-primary plan-cta" href="/#tool">{t.openFreeTuner}</a>
                      )}
                    </article>
                  );
                })}
              </Cards>
            ) : null}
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
                        {row.cells.map((cell, j) =>
                          j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {s.table.lastCheckedAt ? (
                  <figcaption className="table-checked">
                    Checked <time dateTime={s.table.lastCheckedAt}>{s.table.lastCheckedAt}</time>
                  </figcaption>
                ) : null}
              </figure>
            ) : null}
          </Section>
        ))}
        {c.faq && c.faq.length ? (
          <Section id="faq" title={t.faqTitle}>
            <dl className="faq-list">
              {c.faq.map((q) => (
                <div className="faq-item" key={q.question}>
                  <dt>{q.question}</dt>
                  <dd><RichText text={q.answer} /></dd>
                </div>
              ))}
            </dl>
          </Section>
        ) : null}
        <p className="page-updated">
          Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
        </p>
        <Closing
          id="closing"
          title={t.openFreeTuner}
          line={c.description}
          action={<a className="btn btn-primary" href="/#tool">{t.openFreeTuner}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
