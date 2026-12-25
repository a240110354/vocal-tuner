// Vocal pitch monitor page, per the approved drawing: the phrase recorder
// first, then what this monitor adds over the home tuner beside the steps
// card, the FAQ, and one closing action back to the monitor.
import { HeroTool, Section, Closing, Container } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PitchTunerDeck from "@/components/native/tools/PitchTunerDeck";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";

type CopyBody = {
  id?: string; title?: string; body?: string;
  steps?: Array<{ title?: string; body?: string }>;
  items?: Array<{ title?: string; body?: string }>;
};

export default function VocalPitchMonitorPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as {
    title: string; description: string; h1: string; heroText: string;
    sections: CopyBody[]; faq?: Array<{ question: string; answer: string }>;
    lastUpdated?: string;
  };
  const t = uiStringsFor(config.language);
  const first = c.sections[0];
  const second = c.sections[1];
  const last = c.sections[c.sections.length - 1];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={c.h1} intro={c.heroText}>
          <div className="tool-shell" id="start">
            <PitchTunerDeck strings={t} variant="phrase" />
          </div>
        </HeroTool>
        <article className="page-reading">
        {first && second ? (
          <section className="ss-section" aria-label={`${first.title} and ${second.title}`}>
            <Container className="home-duo">
              <div className="duo-main" id={first.id} aria-labelledby={`${first.id}-title`}>
                <h2 id={`${first.id}-title`}>{first.title}</h2>
                {first.body ? <p className="duo-lead"><RichText text={first.body} /></p> : null}
                {first.items?.length ? (
                  <div className="duo-points">
                    {first.items.map((item, i) => (
                      <div className="duo-point" key={item.title ?? i}>
                        {item.title ? <h3>{item.title}</h3> : null}
                        {item.body ? <p><RichText text={item.body} /></p> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              <aside className="duo-aside help-card" id={second.id} aria-labelledby={`${second.id}-title`}>
                <h2 id={`${second.id}-title`}>{second.title}</h2>
                {second.body ? <p><RichText text={second.body} /></p> : null}
                {second.steps?.length ? (
                  <ol className="steps-list">
                    {second.steps.map((step, i) => (
                      <li key={step.title ?? i}>
                        {step.title ? <h3>{step.title}</h3> : null}
                        {step.body ? <p><RichText text={step.body} /></p> : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
              </aside>
            </Container>
          </section>
        ) : null}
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
        {c.lastUpdated ? (
          <p className="page-updated">
            Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
          </p>
        ) : null}
        </article>
        <Closing
          id={last?.id ?? "record-again"}
          title={last?.title ?? ""}
          line={last?.body ? <RichText text={last.body} /> : undefined}
          action={<a className="btn btn-primary" href="#tool">{t.closingPhrase}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
