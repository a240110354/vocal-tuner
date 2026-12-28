// Vocal Tuner home. The tuner owns the first screen; the sections follow the
// approved drawing: a steps walk beside a sticky before/after lane figure
// drawn in code, the free-vs-cloud lane table, prose, practice, FAQ, and one
// closing action back to the tool.
import { Closing, Container, HeroTool, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PitchTunerDeck from "@/components/native/tools/PitchTunerDeck";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { RichText } from "./RichText";
import { MediaFigure } from "./MediaFigure";

type CopyBody = {
  dateModified?: string;
  id?: string;
  title?: string;
  body?: string;
  steps?: Array<{ title?: string; body?: string }>;
  items?: Array<{ title?: string; body?: string }>;
  ctas?: Array<{ label: string; href: string; primary?: boolean }>;
  table?: {
    caption?: string;
    columns?: string[];
    lastCheckedAt?: string;
    rows?: Array<{ cells?: string[]; recordKey?: string }>;
  };
};

// The paid lane's side of the home lane table, derived from the site's own
// pricing facts (content/pricing.json plans and compare table). The free
// lane's values come verbatim from the approved table above.
const PAID_LANE: Record<string, string> = {
  "lane-where": "Cloud + your device",
  "lane-upload": "Sent to the server, never stored",
  "lane-signin": "Comes with purchase",
  "lane-allowance": "200 cloud minutes a month",
  "lane-bestfor": "Long files",
};

function LaneTable({ table }: { table: NonNullable<CopyBody["table"]> }) {
  const columns = table.columns ?? [];
  return (
    <>
      <div className="ss-scroll">
        <table className="lane-table">
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Aspect</span>
              </th>
              {columns.map((col) => (
                <th scope="col" key={col}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(table.rows ?? []).map((row) => (
              <tr key={row.recordKey ?? row.cells?.[0]}>
                <th scope="row">{row.cells?.[0]}</th>
                <td className="lane-free">{row.cells?.[1]}</td>
                <td>{(row.recordKey && PAID_LANE[row.recordKey]) || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt ? (
        <p className="table-note">
          Checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
        </p>
      ) : null}
    </>
  );
}

// Code-drawn, not a photo: the before/after pitch trace, one lane per state.
function TraceFigure() {
  return (
    <figure className="ba-figure">
      <div className="ba-canvas">
        <svg
          className="ba-svg"
          viewBox="0 0 340 216"
          role="img"
          aria-label="Two pitch lanes. Before correction the note blocks sit above or below the target line; after correction the blocks sit closer to it."
        >
          <text className="ba-lane-label" x="12" y="66">
            Before
          </text>
          <line className="ba-centre" x1="66" y1="62" x2="328" y2="62" />
          <rect className="ba-note off" x="72" y="34" width="50" height="10" rx="5" />
          <rect className="ba-note off" x="130" y="74" width="42" height="10" rx="5" />
          <rect className="ba-note off" x="180" y="26" width="38" height="10" rx="5" />
          <rect className="ba-note off" x="226" y="55" width="50" height="10" rx="5" />
          <rect className="ba-note off" x="284" y="66" width="40" height="10" rx="5" />
          <circle className="ba-dot" cx="199" cy="31" r="4" />
          <circle className="ba-dot" cx="151" cy="79" r="4" />
          <text className="ba-cents sharp" x="199" y="18">
            +22¢
          </text>
          <text className="ba-cents flat" x="151" y="100">
            −18¢
          </text>
          <text className="ba-lane-label" x="12" y="172">
            After
          </text>
          <line className="ba-centre" x1="66" y1="168" x2="328" y2="168" />
          <rect className="ba-note ok" x="72" y="155" width="50" height="10" rx="5" />
          <rect className="ba-note ok" x="130" y="169" width="42" height="10" rx="5" />
          <rect className="ba-note ok" x="180" y="152" width="38" height="10" rx="5" />
          <rect className="ba-note ok" x="226" y="163" width="50" height="10" rx="5" />
          <rect className="ba-note ok" x="284" y="166" width="40" height="10" rx="5" />
          <text className="ba-cents ok" x="184" y="196">
            closer to target
          </text>
        </svg>
      </div>
      <figcaption>Raise Strength to pull notes closer to the target line. Lower it for a lighter touch. Vibrato can remain even at full strength.</figcaption>
    </figure>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const c = content as unknown as {
    title: string;
    description: string;
    h1: string;
    heroText: string;
    dateModified?: string;
    ctas: Array<{ label: string; href: string; primary?: boolean }>;
    sections: CopyBody[];
    faq?: Array<{ question: string; answer: string }>;
  };
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={c.h1} intro={c.heroText}>
          <PitchTunerDeck strings={t} variant="tuner" />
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
                          <p>{st.body}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <aside className="ba-aside">
                    <TraceFigure />
                  </aside>
                </div>
              </Section>
            );
          }
          if (s.id === "free-vs-cloud" && s.table) {
            return (
              <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
                <LaneTable table={s.table} />
              </Section>
            );
          }
          if (s.id === "practice") {
            return (
              <Section
                key={s.id}
                id={s.id}
                title={s.title}
                lead={s.body ? <RichText text={s.body} /> : undefined}
                aside={
                  <MediaFigure
                    src="/images/phone-practice-corner.png"
                    alt="A phone propped on books on a quiet desk, ready for a practice session"
                    caption="A quiet corner and a propped phone are the whole setup."
                    width={1200}
                    height={800}
                  />
                }
              />
            );
          }
          // The closing renders once, after the FAQ, as the page's last section.
          if (s.id === "closing") return null;
          // Prose sections (before-after, why-browser): lead answers the
          // question, items (when present) follow as paragraphs.
          return (
            <Section
              key={s.id}
              id={s.id}
              title={s.title}
              lead={s.body ? <RichText text={s.body} /> : undefined}
            >
              {s.items?.length ? (
                <div className="prose-items">
                  {s.items.map((it) => (
                    <p className="prose-item" key={it.title}>
                      <strong>{it.title}.</strong> <RichText text={it.body ?? ""} />
                    </p>
                  ))}
                </div>
              ) : null}
            </Section>
          );
        })}
        {c.faq?.length ? (
          <Section id="faq" title={t.faqTitle}>
            <dl className="faq-list">
              {c.faq.map((f) => (
                <div className="faq-item" key={f.question}>
                  <dt>{f.question}</dt>
                  <dd>
                    <RichText text={f.answer} />
                  </dd>
                </div>
              ))}
            </dl>
          </Section>
        ) : null}
        {c.dateModified ? (
          <Container>
            <p className="page-updated">
              Last updated <time dateTime={c.dateModified}>{c.dateModified}</time>
            </p>
          </Container>
        ) : null}
        {c.sections.filter((s) => s.id === "closing").map((s) => (
          <Closing
            key={s.id}
            id={s.id}
            title={s.title}
            line={s.body}
            action={
              <div className="section-ctas">
                <a href="#tool" className="btn btn-primary">
                  {(c.ctas ?? [])[0]?.label}
                </a>
              </div>
            }
          />
        ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
