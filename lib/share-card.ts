import rawCards from "./share-images.json";

// The picture a shared link shows (og:image, twitter:image). Written by
// scripts/optimize-images.mjs before `next build`: the 1200x630 card it cut
// from the site's share image (lib/site-config.json ogImage), or, when the
// site has no raster picture at all, the card it drew of the site's own logo.
// The checked-in default is empty, so a build that skipped the prebuild step
// still compiles and shares the raster picture itself.
//
// Never an SVG: Facebook, X, LinkedIn and chat apps draw no card for one, and
// mashup-maker.com shared its SVG logo from every page (2026-11-25). The
// renderer falls back to the SVG logo itself only when no card was made.

export type ShareCard = { src: string; width?: number; height?: number };
export type ShareCards = Record<string, ShareCard & { sha?: string }>;

const cards = rawCards as ShareCards;
const RASTER = /\.(?:png|jpe?g|webp|gif)(?:[?#].*)?$/i;

/** The card for a picture in a given card list: its cut card, else the picture when it is a raster, else nothing. */
export function shareCardFrom(list: ShareCards, src: string | null | undefined): ShareCard | null {
  if (!src) return null;
  const card = list[src];
  if (card?.src && RASTER.test(card.src)) {
    return { src: card.src, ...(card.width ? { width: card.width } : {}), ...(card.height ? { height: card.height } : {}) };
  }
  return RASTER.test(src) ? { src } : null;
}

/** The card a page shares for a picture (the page's hero, the site's share image, its logo). */
export function shareCard(src: string | null | undefined): ShareCard | null {
  return shareCardFrom(cards, src);
}

// ---------------------------------------------------------------------------
// The visitor's own share card: the take's pitch trace drawn onto a canvas
// with in-tune / flat / sharp annotations and the take's stats. Client-side
// only — a component calls takeShareCardBlob() after a recording exists.
// ---------------------------------------------------------------------------

export type TakeSharePoint = { t: number; mf: number; cents: number };

export type TakeShareData = {
  slot: string;
  points: TakeSharePoint[];
  inTunePct: number;
  duration: number;
  lowest: number | null;
  highest: number | null;
};

export type TakeShareLabels = {
  title: string;
  summary: string;
  inTune: string;
  flat: string;
  sharp: string;
  site: string;
  noteName: (midi: number) => string;
};

// The site's own palette (app/globals.css :root), so the card reads as the
// page the visitor just used.
const CARD = {
  bg: "#f1f4f2",
  panel: "#ffffff",
  line: "#c9d4ce",
  text: "#17211d",
  textDim: "#5c6a64",
  accent: "#b0145f",
  accentDeep: "#8c0e4b",
  inTune: "#1b7f4b",
  flat: "#b93a1b",
} as const;

const CARD_W = 1200;
const CARD_H = 630;

function timeLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Draws the take's annotated share card (1200x630) on a fresh canvas. Client-side only. */
export function drawTakeShareCard(data: TakeShareData, labels: TakeShareLabels): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // backdrop
  ctx.fillStyle = CARD.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // trace panel
  const pad = 40;
  const panelX = pad;
  const panelY = 108;
  const panelW = CARD_W - pad * 2;
  const panelH = CARD_H - panelY - 150;
  ctx.fillStyle = CARD.panel;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 16);
  ctx.fill();
  ctx.strokeStyle = CARD.line;
  ctx.lineWidth = 1;
  ctx.stroke();

  // title + slot badge
  ctx.fillStyle = CARD.text;
  ctx.font = "700 40px Georgia, 'Times New Roman', serif";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(labels.title, pad, 66);
  if (data.slot) {
    const badge = data.slot;
    ctx.font = "700 24px system-ui, sans-serif";
    const w = ctx.measureText(badge).width + 28;
    ctx.fillStyle = CARD.accent;
    ctx.beginPath();
    ctx.roundRect(pad + 460, 30, w, 38, 19);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(badge, pad + 460 + 14, 57);
  }

  // trace geometry
  const hasPoints = data.points.length > 0;
  const tMax = hasPoints ? Math.max(data.duration, data.points[data.points.length - 1].t, 0.001) : 1;
  const mfList = data.points.map((p) => p.mf);
  const mfLow = hasPoints ? Math.floor(Math.min(...mfList)) - 1 : 0;
  const mfHigh = hasPoints ? Math.ceil(Math.max(...mfList)) + 1 : 12;
  const xFor = (t: number) => panelX + 30 + (t / tMax) * (panelW - 60);
  const yFor = (mf: number) => panelY + panelH - 30 - ((mf - mfLow) / Math.max(1, mfHigh - mfLow)) * (panelH - 60);

  // note gridlines with note names at the left edge
  ctx.font = "600 15px system-ui, sans-serif";
  for (let m = Math.max(0, mfLow); m <= mfHigh; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (pc !== 0) continue;
    const y = yFor(m);
    ctx.strokeStyle = CARD.line;
    ctx.beginPath();
    ctx.moveTo(panelX + 30, y);
    ctx.lineTo(panelX + panelW - 30, y);
    ctx.stroke();
    ctx.fillStyle = CARD.textDim;
    ctx.fillText(labels.noteName(m), panelX + 8, y - 6);
  }

  // centre line (perfect tune)
  if (hasPoints) {
    ctx.strokeStyle = CARD.inTune;
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    const yMid = panelY + panelH / 2;
    ctx.moveTo(panelX + 30, yMid);
    ctx.lineTo(panelX + panelW - 30, yMid);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // the trace itself: in-tune segments and flat/sharp annotated dots
  const pts = data.points;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (b.t - a.t > 1.5) continue;
    ctx.strokeStyle = Math.abs(b.cents) <= 20 ? CARD.inTune : CARD.textDim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(xFor(a.t), yFor(a.mf + a.cents / 100));
    ctx.lineTo(xFor(b.t), yFor(b.mf + b.cents / 100));
    ctx.stroke();
  }
  const step = Math.max(1, Math.floor(pts.length / 220));
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i];
    const inTune = Math.abs(p.cents) <= 20;
    ctx.fillStyle = inTune ? CARD.inTune : p.cents < 0 ? CARD.flat : CARD.accent;
    ctx.beginPath();
    ctx.arc(xFor(p.t), yFor(p.mf + p.cents / 100), inTune ? 3 : 5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!hasPoints) {
    ctx.fillStyle = CARD.textDim;
    ctx.font = "400 20px system-ui, sans-serif";
    ctx.fillText("—", panelX + panelW / 2, panelY + panelH / 2);
  }

  // legend: in tune / flat / sharp
  let lx = pad;
  const legendY = panelY + panelH + 34;
  const legend: Array<[string, string]> = [
    [labels.inTune, CARD.inTune],
    [labels.flat, CARD.flat],
    [labels.sharp, CARD.accent],
  ];
  ctx.font = "600 17px system-ui, sans-serif";
  for (const [word, color] of legend) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx + 7, legendY - 6, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = CARD.textDim;
    ctx.fillText(word, lx + 22, legendY);
    lx += 22 + ctx.measureText(word).width + 28;
  }

  // stats line + site
  ctx.fillStyle = CARD.text;
  ctx.font = "700 30px system-ui, sans-serif";
  ctx.fillText(labels.summary || `${data.inTunePct}% · ${timeLabel(data.duration)}`, pad, CARD_H - 34);
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillStyle = CARD.accentDeep;
  ctx.fillText(labels.site, CARD_W - pad - ctx.measureText(labels.site).width, CARD_H - 34);

  return canvas;
}

/** The visitor's share card as a PNG blob (for navigator.share and the download fallback). */
export function takeShareCardBlob(data: TakeShareData, labels: TakeShareLabels): Promise<Blob | null> {
  return new Promise((resolve) => {
    drawTakeShareCard(data, labels).toBlob((blob) => resolve(blob), "image/png");
  });
}
