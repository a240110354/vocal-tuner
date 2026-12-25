// Shared legal-page renderer: privacy, terms, cookies and refund all state a
// policy. The page keeps its own composition (document layout, one reading
// column) rather than reusing a marketing page's skeleton.
import { Container, Faq, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";
import { uiStringsFor } from "@/lib/ui-strings";

type LegalBody = {
  title: string; description: string; h1: string; heroText?: string;
  sections: Array<{ id?: string; title?: string; body?: string; items?: Array<{ title?: string; body?: string }> }>;
  faq?: Array<{ question: string; answer: string }>;
  lastUpdated?: string;
};

export default function LegalPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as LegalBody;
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container className="legal-page">
          <article>
          <Section id="policy-top" level={1} title={c.h1} lead={c.heroText} />
          {c.sections.map((s, i) => (
            <Section
              key={s.id ?? i}
              id={s.id ?? `section-${i}`}
              title={s.title}
              className="legal-section"
            >
              {s.body ? (
                <div className="ss-body prose">
                  {s.body.split("\n\n").map((para, j) => (
                    <p key={j}>
                      <RichText text={para} />
                    </p>
                  ))}
                </div>
              ) : null}
              {s.items ? (
                <ul className="legal-list">
                  {s.items.map((item, j) => (
                    <li key={j}>
                      {item.title ? <strong>{item.title}</strong>
                        : null}
                      {item.body ? (
                        <span>
                          {" "}
                          <RichText text={item.body} />
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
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
            <Container>
              <p className="page-updated">
                Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
              </p>
            </Container>
          ) : null}
          </article>
        </Container>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
