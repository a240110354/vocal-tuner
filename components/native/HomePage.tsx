// Vocal Tuner home: the live tuner as the first screen's subject, the phrase
// tracer beside it, then the approved sections in their approved order.
import { HeroTool, Section, Cards, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PitchTunerDeck from "@/components/native/tools/PitchTunerDeck";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";
import { MediaFigure } from "./MediaFigure";

type CopyBody = { id?: string; title?: string; body?: string; steps?: Array<{ title?: string; body?: string }>; items?: Array<{ title?: string; body?: string }>; ctas?: Array<{ label: string; href: string; primary?: boolean }> };

// The asset plan's page media, keyed to the section each entry binds to.
const PAGE_MEDIA: Record<string, React.ReactElement> = {
  "how-to-use": (
    <MediaFigure
      src="/images/phone-practice-corner.png"
      alt="A phone propped on books on a quiet desk, ready for a practice session"
      caption="A quiet corner and a propped phone are the whole setup."
      width={1200}
      height={800}
    />
  ),
  "how-it-works": (
    <MediaFigure
      src="/images/quiet-room-warmup.png"
      alt="A close-up of a relaxed singer humming a warm-up"
      caption="A steady, relaxed voice is the clean signal pitch detection reads."
      width={900}
      height={900}
    />
  ),
  "vocal-tuner-app": (
    <MediaFigure
      src="/images/singer-practicing-hero.png"
      alt="A singer holding a sustained note at home in the evening beside an open laptop"
      caption="The browser you already have is the whole app — no download, no sign-up."
      width={900}
      height={1200}
    />
  ),
};

// Drawn-in-code tables that give the longer sections a visual anchor.
const PAGE_TABLES: Record<string, React.ReactElement> = {
  "how-to-use": (
    <figure className="cents-figure">
      <table>
        <caption>While you sing, the page shows</caption>
        <thead>
          <tr><th scope="col">You do</th><th scope="col">The page shows</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Allow the microphone</th><td>The gauge wakes on your note</td></tr>
          <tr><th scope="row">Sing a sustained note</th><td>The note name, plus cents: − flat, + sharp</td></tr>
          <tr><th scope="row">Record a phrase</th><td>The pitch trace, with flat and sharp spots marked</td></tr>
        </tbody>
      </table>
    </figure>
  ),
  "open-the-site": (
    <figure className="cents-figure">
      <table>
        <caption>What you need to start</caption>
        <thead>
          <tr><th scope="col">You need</th><th scope="col">Where it comes from</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">A microphone</th><td>Built into the phone or computer you already have</td></tr>
          <tr><th scope="row">A quiet room</th><td>Anywhere you can sing without background noise</td></tr>
          <tr><th scope="row">An account</th><td>None — no sign-up</td></tr>
          <tr><th scope="row">A download</th><td>None — it runs in the browser you already have</td></tr>
        </tbody>
      </table>
    </figure>
  ),
};


export default function HomePage({ content, config }: NativeRouteProps) {
  const c = content as unknown as {
    title: string; description: string; h1: string; heroText: string;
    ctas: Array<{ label: string; href: string; primary?: boolean }>;
    sections: CopyBody[]; faq?: Array<{ question: string; answer: string }>;
    schema?: object; lastUpdated?: string;
  };
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={c.h1} intro={c.heroText}>
          <div className="tool-shell" id="start">
            <PitchTunerDeck strings={t} variant="tuner" />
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
            {s.id === "record-a-phrase" ? (
              <figure className="trace-figure">
                <svg className="trace-svg" viewBox="0 0 720 150" role="img" aria-label="A drawn pitch curve around a centre line, with flat and sharp spots marked.">
                  <line className="trace-centre" x1="16" x2="704" y1="75" y2="75" />
                  <path className="trace-line" d="M16 62 L120 62 C142 62 150 96 172 96 L258 96 C284 96 300 48 322 48 L428 48 C452 48 460 88 482 88 L560 88 C588 88 600 70 622 72 L704 72" />
                  <circle className="trace-dot" cx="215" cy="96" r="5" />
                  <circle className="trace-dot" cx="375" cy="48" r="5" />
                  <text className="trace-note trace-flat" x="215" y="126" textAnchor="middle">flat</text>
                  <text className="trace-note trace-sharp" x="375" y="32" textAnchor="middle">sharp</text>
                </svg>
                <figcaption>One sung phrase, traced: the centre line is the target note.</figcaption>
              </figure>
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
            {s.id === "how-it-works" ? (
              <figure className="cents-figure">
                <table>
                  <caption>The cents readout, read plainly</caption>
                  <thead>
                    <tr><th scope="col">Reading</th><th scope="col">What it means</th></tr>
                  </thead>
                  <tbody>
                    <tr><th scope="row">Near 0, within about 10 cents</th><td>In tune — ten cents off is barely audible</td></tr>
                    <tr><th scope="row">20 to 30 cents off</th><td>Noticeably flat or sharp — 30 is a clear miss</td></tr>
                    <tr><th scope="row">−50 to +50</th><td>The readout's whole range: negative is flat, positive is sharp</td></tr>
                  </tbody>
                </table>
              </figure>
            ) : null}
            {s.id === "limits" ? (
              <figure className="limits-figure">
                <table>
                  <caption>Free and Premium, side by side</caption>
                  <thead>
                    <tr><th scope="col"><span className="visually-hidden">Feature</span></th><th scope="col">Free</th><th scope="col">Premium</th></tr>
                  </thead>
                  <tbody>
                    <tr><th scope="row">Tuner, phrase trace, vocal range test</th><td>Included</td><td>Included</td></tr>
                    <tr><th scope="row">Saved practice history</th><td>This browser only</td><td>500 saved sessions — coming soon</td></tr>
                    <tr><th scope="row">Take downloads (WAV)</th><td>Not included</td><td>100 a month — coming soon</td></tr>
                    <tr><th scope="row">Devices</th><td>This browser</td><td>5 synced devices — coming soon</td></tr>
                  </tbody>
                </table>
              </figure>
            ) : null}
            {PAGE_TABLES[s.id ?? ""] ?? null}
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
          id="start"
          title={c.ctas[0]?.label}
          line={c.description}
          action={<a className="btn btn-primary" href="#tool">{t.startMic}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
