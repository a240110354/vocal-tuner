// Contact page: the form sits where the eye lands, under the h1; the approved
// sections follow, telling the visitor what to write and what to expect.
import { Container, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import ContactForm from "./ContactForm";
import { RichText } from "./RichText";
import { uiStringsFor } from "@/lib/ui-strings";

type ContactBody = {
  title: string; description: string; h1: string; heroText?: string; lastUpdated?: string;
  sections: Array<{ id?: string; title?: string; body?: string; items?: Array<{ title?: string; body?: string }> }>;
};

export default function ContactPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as ContactBody;
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Container className="contact-page">
          <article>
          <Section id="write" level={1} title={c.h1} lead={c.description}>
            <ContactForm />
          </Section>
          {c.sections.map((s, i) => (
            <Section key={s.id ?? i} id={s.id ?? `section-${i}`} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined}>
              {s.items ? (
                <ul className="contact-kinds">
                  {s.items.map((item, j) => (
                    <li key={j}>
                      {item.title ? <strong>{item.title}</strong> : null}
                      {item.body ? <span>{" "}<RichText text={item.body} /></span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
          ))}
          {c.lastUpdated ? (
            <Container>
              <p className="page-updated">
                Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
              </p>
            </Container>
          ) : null}
          <Section id="tune-now" title={t.tuneNow}>
            <a className="btn btn-primary" href="/#tool">{t.openFreeTuner}</a>
          </Section>
          </article>
        </Container>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
