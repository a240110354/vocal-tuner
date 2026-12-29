// Vocal range test page. The live tuner owns the first screen — one compact
// title line, then the tool; the approved hero text sits below the tool as its
// explanation. The sections follow the visitor's questions: how to run the
// test (numbered walk beside a code-drawn readout figure), reading the
// result, what to do next, FAQ, and one closing action back to the tool.
import { Cards, Closing, HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PitchTunerDeck from "@/components/native/tools/PitchTunerDeck";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";

type SectionCopy = {
  id?: string;
  title?: string;
  body?: string;
  steps?: Array<{ title?: string; body?: string }>;
  items?: Array<{ title?: string; body?: string }>;
};

// Code-drawn, not a photo: what the page shows while you sing (the note name,
// the cents needle, the mic level) and the two names the test ends with. The
// readout is the tool's own math on a real 219.2 Hz tone (A3, 6 cents flat);
// the G2–G4 span is the approved copy's worked example.
function RangeFigure() {
  return (
    <figure className="ba-figure">
      <div className="ba-canvas">
        <svg
          className="ba-svg"
          viewBox="0 0 340 236"
          role="img"
          aria-label="A live readout naming the note A3, six cents flat, with a mic level bar, above a range line marked from G2 to G4."
        >
          <rect className="rf-panel" x="8" y="8" width="324" height="116" rx="12" />
          <text className="rf-label" x="20" y="32">
            Live readout
          </text>
          <text className="rf-note" x="20" y="78">
            A3
          </text>
          <text className="rf-cents rf-cents-ok" x="20" y="102">
            −6 cents off the note
          </text>
          <rect className="rf-track" x="150" y="62" width="162" height="12" rx="6" />
          <line className="rf-centre" x1="231" y1="58" x2="231" y2="78" />
          <rect className="rf-marker" x="221" y="58" width="4" height="20" rx="2" />
          <rect className="rf-track" x="184" y="104" width="128" height="8" rx="4" />
          <rect className="rf-level" x="184" y="104" width="77" height="8" rx="4" />
          <text className="rf-label" x="184" y="97">
            Mic level
          </text>
          <rect className="rf-panel" x="8" y="136" width="324" height="92" rx="12" />
          <text className="rf-label" x="20" y="160">
            Your range
          </text>
          <line className="rf-line" x1="24" y1="200" x2="316" y2="200" />
          {Array.from({ length: 25 }, (_, i) => {
            const x = 24 + i * 12.17;
            const octave = i % 12 === 0;
            return (
              <line
                key={i}
                className={octave ? "rf-tick rf-tick-octave" : "rf-tick"}
                x1={x}
                y1={octave ? 192 : 196}
                x2={x}
                y2={208}
              />
            );
          })}
          <line className="rf-end" x1="24" y1="188" x2="24" y2="212" />
          <line className="rf-end" x1="316" y1="188" x2="316" y2="212" />
          <text className="rf-name" x="24" y="222" textAnchor="middle">
            G2
          </text>
          <text className="rf-name" x="316" y="222" textAnchor="middle">
            G4
          </text>
        </svg>
      </div>
      <figcaption>
        While you sing, the page names each note and shows how close to centre
        it is; at the end your range is the two names you sustained — here, G2
        to G4.
      </figcaption>
    </figure>
  );
}

export default function VocalRangeTestPage({ content, config }: NativeRouteProps) {
  const c = content as {
    description?: string;
    h1?: string;
    heroText?: string;
    dateModified?: string;
    ctas?: Array<{ label: string; href: string; primary?: boolean }>;
    sections?: SectionCopy[];
    faq?: Array<{ question?: string; answer?: string }>;
  };
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={c.h1} intro={
          <div className="ss-detail"><p className="page-lede">{c.heroText}</p></div>
        }>
          <PitchTunerDeck strings={t} variant="range" />
        </HeroTool>
        {(c.sections ?? []).map((s) => {
          if (!s?.id) return null;
          if (s.id === "how-it-works") {
            return (
              <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
                <div className="steps-row">
                  <ol className="step-walk">
                    {(s.steps ?? []).map((st, i) => (
                      <li key={st.title ?? i}>
                        <span className="step-num" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div>
                          <h3>{st.title}</h3>
                          <ul className="ss-flow">
                            {st.body?.split(/(?<=\.)\s+/).map((point) => (
                              <li key={point}>{point}</li>
                            ))}
                          </ul>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <aside className="ba-aside">
                    <RangeFigure />
                  </aside>
                </div>
              </Section>
            );
          }
          if (s.id === "reading-the-result") {
            return (
              <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
                <Cards>
                  {(s.items ?? []).map((it, i) => (
                    <div className="info-card" key={it.title ?? i}>
                      <h3>{it.title}</h3>
                      <p>{it.body}</p>
                    </div>
                  ))}
                </Cards>
              </Section>
            );
          }
          return (
            <Section
              key={s.id}
              id={s.id}
              title={s.title}
              lead={s.body ? <RichText text={s.body} /> : undefined}
            />
          );
        })}
        {c.faq?.length ? (
          <Section id="faq" title={t.faqTitle}>
            <dl className="faq-list">
              {c.faq.map((f) => (
                <div className="faq-item" key={f.question}>
                  <dt>{f.question}</dt>
                  <dd>
                    <RichText text={f.answer ?? ""} />
                  </dd>
                </div>
              ))}
            </dl>
          </Section>
        ) : null}
        {c.dateModified ? (
          <p className="page-updated">
            Last updated <time dateTime={c.dateModified}>{c.dateModified}</time>
          </p>
        ) : null}
        <Closing
          id="closing"
          title={c.ctas?.[0]?.label ?? t.rangeTestNow}
          action={
            <a className="btn btn-primary" href="#tool">
              {t.rangeTestNow}
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
