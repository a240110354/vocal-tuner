// Contact: the form sits where the eye lands, under the h1; the approved
// sections (what to write, what the site cannot help with) sit beside it on
// desktop and below it on a phone. The form's words come from ui-strings via
// props; the submit button carries the page's approved cta label.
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
            <Section id="write" level={1} title={c.h1} lead={c.heroText ?? c.description}>
              <div className="contact-grid">
                <ContactForm
                  strings={{
                    emailLabel: t.contactEmailLabel,
                    emailPlaceholder: t.contactEmailPlaceholder,
                    messageLabel: t.contactMessageLabel,
                    messagePlaceholder: t.contactMessagePlaceholder,
                    send: t.contactSend,
                    sending: t.contactSending,
                    sent: t.contactSent,
                    fail: t.contactFail,
                  }}
                />
                <aside className="contact-aside">
                  {c.sections.map((s, i) => (
                    <section key={s.id ?? i} id={s.id} className="contact-kind">
                      {s.title ? <h2>{s.title}</h2> : null}
                      {s.body ? <p><RichText text={s.body} /></p> : null}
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
                    </section>
                  ))}
                </aside>
              </div>
            </Section>
            {c.lastUpdated ? (
              <p className="page-updated">
                Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
              </p>
            ) : null}
          </article>
        </Container>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
