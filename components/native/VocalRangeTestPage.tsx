// Vocal range test page: the RangeTest recorder as the first screen's
// subject, then the approved sections in their approved order.
import { HeroTool, Section, Cards, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PitchTunerDeck from "@/components/native/tools/PitchTunerDeck";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";
import { MediaFigure } from "./MediaFigure";

// The asset plan's media for this route, placed in its planned sections.
type PageMedia = React.ReactElement;
const PAGE_MEDIA: Record<string, PageMedia> = {
  "how-to-use": (
    <MediaFigure
      src="/images/singer-low-note.png"
      alt="A singer finding their lowest note at a piano"
      caption="Sliding down until the note no longer stays steady — the bottom of the range."
      width={1200}
      height={800}
    />
  ),
};

export default function VocalRangeTestPage({ content, config }: NativeRouteProps) {
  const c = content as unknown as {
    title: string; description: string; h1: string; heroText: string;
    ctas: Array<{ label: string; href: string; primary?: boolean }>;
    sections: Array<{ id?: string; title?: string; body?: string; steps?: Array<{ title?: string; body?: string }>; items?: Array<{ title?: string; body?: string }>; ctas?: Array<{ label: string; href: string; primary?: boolean }> }>;
    faq?: Array<{ question: string; answer: string }>;
    schema?: object;
    lastUpdated?: string;
  };
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={c.h1} intro={c.heroText}>
          <div className="tool-shell">
            <PitchTunerDeck strings={t} variant="range" />
          </div>
        </HeroTool>
        {c.sections.map((s) => (
          <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined} aside={s.id === undefined ? undefined : PAGE_MEDIA[s.id]}>
            {s.steps ? (
              <Cards>
                {s.steps.map((item, i) => (
                  <article className="info-card" key={item.title ?? i}>
                    {item.title ? <h3>{item.title}</h3> : null}
                    {item.body ? <p><RichText text={item.body} /></p> : null}
                  </article>
                ))}
              </Cards>
            ) : null}
            {s.items ? (
              <Cards>
                {s.items.map((item, i) => (
                  <article className="info-card" key={item.title ?? i}>
                    {item.title ? <h3>{item.title}</h3> : null}
                    {item.body ? <p><RichText text={item.body} /></p> : null}
                  </article>
                ))}
              </Cards>
            ) : null}
            {s.ctas?.length ? (
              <div className="section-ctas">
                {s.ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "btn btn-primary" : "btn btn-secondary"} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </div>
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
        {c.lastUpdated ? (
          <p className="page-updated">
            Last updated <time dateTime={c.lastUpdated}>{c.lastUpdated}</time>
          </p>
        ) : null}
        <Closing
          id="closing"
          title={c.ctas[0]?.label}
          line={c.description}
          action={<a className="btn btn-primary" href="#tool">{t.rangeTestNow}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
