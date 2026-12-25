// Vocal Tuner home, per the approved drawing: one compact title line, the live
// tuner, then a 7/5 row — how-it-works prose beside the quiet mic-help card —
// then the FAQ, and one closing action back to the tool.
import { HeroTool, Section, Cards, Closing, Container } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PitchTunerDeck from "@/components/native/tools/PitchTunerDeck";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";

type CopyBody = { id?: string; title?: string; body?: string; steps?: Array<{ title?: string; body?: string }>; items?: Array<{ title?: string; body?: string }>; ctas?: Array<{ label: string; href: string; primary?: boolean }> };

export default function HomePage({ content, config }: NativeRouteProps) {
  const c = content as unknown as {
    title: string; description: string; h1: string; heroText: string;
    ctas: Array<{ label: string; href: string; primary?: boolean }>;
    sections: CopyBody[]; faq?: Array<{ question: string; answer: string }>;
    schema?: object; lastUpdated?: string;
  };
  const t = uiStringsFor(config.language);
  const first = c.sections[0];
  const second = c.sections[1];
  const last = c.sections[c.sections.length - 1];
  const mid = c.sections.slice(2, Math.max(2, c.sections.length - 1));
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={c.h1} intro={c.heroText}>
          <div className="tool-shell" id="start">
            <PitchTunerDeck strings={t} variant="tuner" />
          </div>
        </HeroTool>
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
                <figure className="cents-figure">
                  <table>
                    <caption>The cents readout, read plainly</caption>
                    <thead>
                      <tr><th scope="col">Reading</th><th scope="col">What it means</th></tr>
                    </thead>
                    <tbody>
                      <tr><th scope="row">Near 0, within about 10 cents</th><td>In tune — ten cents off is barely audible</td></tr>
                      <tr><th scope="row">20 to 30 cents off</th><td>Noticeably flat or sharp — 30 is a clear miss</td></tr>
                      <tr><th scope="row">−50 to +50</th><td>The readout&apos;s whole range: negative is flat, positive is sharp</td></tr>
                    </tbody>
                  </table>
                </figure>
              </div>
              <aside className="duo-aside help-card" id={second.id} aria-labelledby={`${second.id}-title`}>
                <h2 id={`${second.id}-title`}>{second.title}</h2>
                {second.body ? <p><RichText text={second.body} /></p> : null}
                {second.items?.length ? (
                  <ul className="help-list">
                    {second.items.map((item, i) => (
                      <li key={item.title ?? i}>
                        {item.title ? <strong>{item.title}</strong> : null}
                        {item.body ? <> <RichText text={item.body} /></> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </aside>
            </Container>
          </section>
        ) : null}
        {mid.map((s) => (
          <Section key={s.id} id={s.id} title={s.title} lead={s.body ? <RichText text={s.body} /> : undefined}>
            {s.items?.length ? (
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
          id={last?.id ?? "check-again"}
          title={last?.title ?? c.ctas[0]?.label ?? ""}
          line={last?.body ? <RichText text={last.body} /> : undefined}
          action={<a className="btn btn-primary" href="#tool">{t.closingCheck}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
