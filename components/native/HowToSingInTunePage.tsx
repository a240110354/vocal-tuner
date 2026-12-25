// "How to sing in tune": the site's guide, in the home's system. Seven short
// sections in the approved order, each anchored by a figure drawn in code from
// the tool's own readings — a cents scale, two sketched takes of one phrase,
// the ten-minute loop — and two named links into the tuner where the reader is
// ready to try: one beside the practice passage, one closing the page.
import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";

type GuideBody = {
  h1: string;
  description: string;
  heroText: string;
  ctas: Array<{ label: string; href: string; primary?: boolean }>;
  sections: Array<{
    id?: string;
    title?: string;
    body?: string;
    steps?: Array<{ title?: string; body?: string }>;
    items?: Array<{ title?: string; body?: string }>;
  }>;
  faq?: Array<{ question: string; answer: string }>;
};

// The cents readout the tuner prints, drawn once: the safe band within about
// ten cents of the centre, and which sign means flat.
function CentsScale() {
  const x = (cents: number) => 10 + ((cents + 50) / 100) * 300;
  return (
    <svg viewBox="0 0 320 78" role="img" aria-label="Scale from minus 50 cents to plus 50 cents with an in-tune band within ten cents of zero">
      <rect x={10} y={30} width={300} height={12} rx={6} fill="var(--surface-2)" />
      <rect x={x(-10)} y={30} width={x(10) - x(-10)} height={12} rx={6} fill="var(--secondary)" fillOpacity={0.3} />
      <rect x={x(-50)} y={30} width={x(-20) - x(-50)} height={12} fill="var(--accent)" fillOpacity={0.22} />
      <rect x={x(20)} y={30} width={x(50) - x(20)} height={12} fill="var(--accent)" fillOpacity={0.22} />
      <line x1={x(0)} y1={22} x2={x(0)} y2={50} stroke="var(--text)" strokeWidth={2} />
      <text x={x(-50)} y={16} textAnchor="middle" fontSize={13} fill="var(--text-muted)">flat</text>
      <text x={x(50)} y={16} textAnchor="middle" fontSize={13} fill="var(--text-muted)">sharp</text>
      <text x={x(-50)} y={64} textAnchor="middle" fontSize={13} fill="var(--text-muted)">−50</text>
      <text x={x(0)} y={64} textAnchor="middle" fontSize={13} fill="var(--text)">0</text>
      <text x={x(50)} y={64} textAnchor="middle" fontSize={13} fill="var(--text-muted)">+50</text>
    </svg>
  );
}

// Two takes of one phrase as the monitor draws them: the first sags flat at
// the phrase end, the second sits closer to each note's centre.
function TraceSketch() {
  return (
    <svg viewBox="0 0 320 170" role="img" aria-label="Two sketched pitch traces over one centre line; the first take sags below the line at the phrase end, the second hugs the line">
      <line x1={10} y1={82} x2={310} y2={82} stroke="var(--line)" strokeWidth={1.5} strokeDasharray="4 5" />
      <path d="M 18 86 C 55 80, 80 108, 118 116 S 190 136, 250 130 S 296 118, 306 122" fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinecap="round" />
      <path d="M 18 84 C 70 78, 120 90, 180 84 S 270 80, 306 84" fill="none" stroke="var(--secondary)" strokeWidth={2.5} strokeLinecap="round" />
      <text x={222} y={152} textAnchor="middle" fontSize={13} fill="var(--accent)">take 1 sags flat</text>
      <text x={150} y={64} textAnchor="middle" fontSize={13} fill="var(--secondary)">take 2, closer to centre</text>
    </svg>
  );
}

// The ten-minute loop the routine section describes, drawn as its time split.
function LoopBar() {
  const parts = [
    { label: "Warm-up", min: 2, op: 0.18 },
    { label: "Target notes", min: 3, op: 0.34 },
    { label: "Phrase takes", min: 3, op: 0.34 },
    { label: "Song", min: 2, op: 0.18 },
  ];
  const total = parts.reduce((sum, p) => sum + p.min, 0);
  let cursor = 0;
  return (
    <svg viewBox="0 0 320 104" role="img" aria-label="Bar split into two minutes of warm-up, three of target notes, three of phrase takes and two of song">
      {parts.map((p) => {
        const w = (p.min / total) * 320;
        const rect = (
          <rect key={p.label} x={cursor} y={20} width={w} height={26} fill="var(--secondary)" fillOpacity={p.op} />
        );
        cursor += w;
        return rect;
      })}
      <rect x={0} y={20} width={320} height={26} fill="none" stroke="var(--line-strong)" strokeWidth={1} />
      <text x={2} y={64} fontSize={13} fill="var(--text-muted)">Warm-up · 2 min</text>
      <text x={112} y={84} textAnchor="middle" fontSize={13} fill="var(--text-muted)">Target notes · 3 min</text>
      <text x={208} y={64} textAnchor="middle" fontSize={13} fill="var(--text-muted)">Phrase takes · 3 min</text>
      <text x={318} y={84} textAnchor="end" fontSize={13} fill="var(--text-muted)">Song · 2 min</text>
    </svg>
  );
}

export default function HowToSingInTunePage({ content, config }: NativeRouteProps) {
  const c = content as unknown as GuideBody;
  const t = uiStringsFor(config.language);
  const byId = new Map(c.sections.map((s) => [s.id ?? "", s]));
  const warm = byId.get("warm-up");
  const range = byId.get("range");
  const match = byId.get("match");
  const record = byId.get("record");
  const habits = byId.get("habits");
  const routine = byId.get("routine");
  const start = byId.get("start");
  const cta = c.ctas[0];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article className="page-reading">
        <Section id="guide-top" level={1} title={c.h1} lead={c.heroText}>
          {cta ? (
            <div className="section-ctas">
              <a className={cta.primary ? "btn btn-primary" : "btn btn-secondary"} href={cta.href}>
                {cta.label}
              </a>
            </div>
          ) : null}
        </Section>

        {warm ? (
          <Section id={warm.id} title={warm.title} lead={warm.body ? <RichText text={warm.body} /> : undefined}>
            {warm.steps?.length ? (
              <ol className="steps-list">
                {warm.steps.map((step, i) => (
                  <li key={step.title ?? i}>
                    {step.title ? <h3>{step.title}</h3> : null}
                    {step.body ? <p><RichText text={step.body} /></p> : null}
                  </li>
                ))}
              </ol>
            ) : null}
          </Section>
        ) : null}

        {range && match ? (
          <section className="ss-section" aria-label={`${range.title} and ${match.title}`}>
            <Container className="home-duo">
              <div className="duo-main" id={range.id} aria-labelledby={`${range.id}-title`}>
                <h2 id={`${range.id}-title`}>{range.title}</h2>
                {range.body ? <p className="duo-lead"><RichText text={range.body} /></p> : null}
              </div>
              <div className="duo-aside" id={match.id} aria-labelledby={`${match.id}-title`}>
                <h2 id={`${match.id}-title`}>{match.title}</h2>
                {match.body ? <p><RichText text={match.body} /></p> : null}
                <figure className="draw-figure">
                  <CentsScale />
                  <figcaption>The tuner&apos;s cents readout, drawn to its scale: the shaded band is within about ten cents of the centre, and the red ends are where the score falls.</figcaption>
                </figure>
              </div>
            </Container>
          </section>
        ) : null}

        {record ? (
          <section className="ss-section" aria-label={`${record.title}, with the two takes sketched`}>
            <Container className="home-duo">
              <div className="duo-main" id={record.id} aria-labelledby={`${record.id}-title`}>
                <h2 id={`${record.id}-title`}>{record.title}</h2>
                {record.body ? <p className="duo-lead"><RichText text={record.body} /></p> : null}
                <div className="section-ctas">
                  <a className="btn btn-secondary" href="/">{t.tryItTuner}</a>
                </div>
              </div>
              <div className="duo-aside">
                <figure className="draw-figure">
                  <TraceSketch />
                  <figcaption>Two takes of one phrase, sketched the way the monitor draws them: the second take sits closer to each note&apos;s centre.</figcaption>
                </figure>
              </div>
            </Container>
          </section>
        ) : null}

        {habits ? (
          <Section id={habits.id} title={habits.title} lead={habits.body ? <RichText text={habits.body} /> : undefined}>
            {habits.items?.length ? (
              <div className="cause-grid">
                {habits.items.map((item, i) => (
                  <div key={item.title ?? i}>
                    {item.title ? <h3>{item.title}</h3> : null}
                    {item.body ? <p><RichText text={item.body} /></p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </Section>
        ) : null}

        {routine ? (
          <Section id={routine.id} title={routine.title} lead={routine.body ? <RichText text={routine.body} /> : undefined}>
            <figure className="draw-figure">
              <LoopBar />
              <figcaption>The ten minutes, drawn as the loop spends them.</figcaption>
            </figure>
          </Section>
        ) : null}

        {start ? (
          <Closing
            id={start.id}
            title={start.title}
            line={start.body ? <RichText text={start.body} /> : undefined}
            action={<a className="btn btn-primary" href="/">{t.tryOnTuner}</a>}
          />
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
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
