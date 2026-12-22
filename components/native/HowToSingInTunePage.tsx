// "How to sing in tune" guide: the site's content page in the same family as
// /vocal-range-test/ — same header, footer, Section/Cards composition and
// reading column, with the copy rendered as approved and links to the site's
// own tools where the guide hands practice over to them.
import { Section, Cards, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichParagraphs, RichText } from "./RichText";

export default function HowToSingInTunePage({ content, config }: NativeRouteProps) {
  const c = content as unknown as {
    h1: string;
    description: string;
    heroText: string;
    ctas: Array<{ label: string; href: string; primary?: boolean }>;
    sections: Array<{ id?: string; title?: string; body?: string; items?: Array<{
      marker?: string;
      title?: string;
      body?: string;
      exercise?: string[];
      cta?: { label: string; href: string };
    }>; table?: { caption?: string; columns: string[]; rows: string[][] } }>;
    faq?: Array<{ question: string; answer: string }>;
  };
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Section id="guide-top" level={1} title={c.h1} lead={c.heroText}>
          {c.ctas.length ? (
            <div className="ss-closing-action">
              {c.ctas.map((cta, i) => (
                <a key={cta.href + cta.label} className={cta.primary ? "btn btn-primary" : "btn"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </div>
          ) : null}
        </Section>
        {c.sections.map((s) => (
          <Section key={s.id ?? s.title} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined}>
            {s.items && s.items.length ? (
              <Cards>
                {s.items.map((item, i) => (
                  <article className="info-card" key={item.title ?? i}>
                    {item.marker ? <strong>{item.marker}</strong> : null}
                    {item.title ? <h3>{item.title}</h3> : null}
                    {item.exercise ? (
                      <ol>
                        {item.exercise.map((step) => <li key={step}><p>{step}</p></li>)}
                      </ol>
                    ) : null}
                    {item.cta ? <a className="btn btn-primary" href={item.cta.href}>{item.cta.label}</a> : null}
                    {item.body ? <RichParagraphs text={item.body} /> : null}
                  </article>
                ))}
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
        <Closing
          id="closing"
          title={c.ctas[0]?.label}
          line={c.description}
          action={<a className="btn btn-primary" href={c.ctas[0]?.href ?? "/"}>{t.openFreeTuner}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
