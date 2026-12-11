"use client";

// The site's one first-party measurement helper (owner-accounts.md,
// "Events"): every event the site reports goes through track() at the moment
// the event actually happens — never on page load, never in a render pass.
// track() reports each event three ways, and the Worker keeps the third:
//   1. a push onto window.__shipsiteEvents (preview and production),
//   2. to every analytics platform the page loads (production only — the
//      tags live in lib/site-config.json's analyticsTags, so on a preview no
//      platform is loaded and these calls land on nothing),
//   3. POST /api/_site/events — the site's Worker keeps the row in D1
//      (table shipsite_events, id "evt_" + 16 hex, occurred_at the Worker's
//      own clock). This site runs "aggregate" privacy, so no session id is
//      ever sent or stored.
// The send is fire-and-forget with keepalive and its response body is
// cancelled (an unread keepalive response body keeps the page off
// network-idle); a failed send is silent — measurement never costs the tool.
//
// checkout, purchase and refund are written by the Worker when a plan is
// granted or refunded; the route refuses them from a browser, so the page
// side reports only the events a visitor's own action produces.

const NAMES = [
  "page_view",
  "task_start",
  "task_complete",
  "task_error",
  "export",
] as const;
const NAME_SET: ReadonlySet<string> = new Set<string>(NAMES);

export type EventName = (typeof NAMES)[number];

type EventWindow = Window & {
  __shipsiteEvents?: { name: string; path: string; at: string }[];
  gtag?: (...args: unknown[]) => void;
  plausible?: (name: string, options?: unknown) => void;
  clarity?: (action: string, value?: unknown) => void;
};

// Every task event carries an in-memory attempt id; task_complete and
// task_error report the attempt task_start opened (owner-accounts, Events).
let attemptSeq = 0;
let currentAttempt: string | null = null;

export function track(name: EventName, props?: Record<string, unknown>, path?: string) {
  if (typeof window === "undefined" || !NAME_SET.has(name)) return;
  const w = window as EventWindow;
  const extra: Record<string, unknown> = { ...(props ?? {}) };
  if (name === "task_start") {
    attemptSeq += 1;
    currentAttempt = `a${attemptSeq}`;
  }
  if (name !== "page_view" && name !== "export" && currentAttempt) {
    if (extra.attempt_id === undefined) extra.attempt_id = currentAttempt;
  }
  const pathName = path ?? window.location.pathname;
  try {
    (w.__shipsiteEvents ??= []).push({ name, path: pathName, at: new Date().toISOString() });
    w.gtag?.("event", name, extra);
    w.plausible?.(name, { props: extra });
    w.clarity?.("event", name);
  } catch {
    /* the data layer is never allowed to break the tool */
  }
  const body = JSON.stringify({
    name,
    path: pathName,
    ...(Object.keys(extra).length > 0 ? { props: extra } : {}),
  });
  try {
    // sendBeacon keeps the request alive past the tab close; keepalive is the
    // fetch fallback for environments without it.
    if (typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      void (async () => {
        const response = await fetch("/api/_site/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: true,
        });
        try {
          await response.body?.cancel();
        } catch {
          /* nothing to cancel */
        }
      })().catch(() => {});
    }
  } catch {
    /* measurement never breaks the tool */
  }
}
