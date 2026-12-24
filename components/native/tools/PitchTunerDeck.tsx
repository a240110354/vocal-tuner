"use client";

// One instrument, two tool specs, as the plan draws the first screen: the
// live tuner (vocal-pitch-tuner) and the phrase trace with two-take
// comparison (phrase-trace-recorder). The microphone feeds a live note
// readout — chromatic gauge and piano reference. Record captures up to 30
// seconds, draws the take's pitch trace with flat and sharp marks, and plays
// it back with a cursor that follows the sound; a second take overlays the
// first so the same phrase can be compared. Everything runs on the device:
// audio and trace never leave the page. The last take is kept in the
// browser's own storage, so a sign-in or a refresh returns to it. Downloading
// a take is Premium's to keep: a free visitor meets the offer right at the
// download control; while payments are still being connected the card says
// so instead and no checkout is offered.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";
import { formatMessage } from "@/lib/ui-strings";
import { detectPitch, midiName, toNote } from "@/lib/pitch";
import { playExampleThrough, stopExampleSource } from "./exampleAudio";
import { clearLastTake, loadLastTake, saveLastTake, type StoredTake } from "@/lib/takes";
import { useAccount } from "@/components/AccountArea";
import { OfferCard, type PaywallOffer } from "@/components/Paywall";
import { track } from "@/lib/shipsite-events";
import { takeShareCardBlob, type TakeShareData } from "@/lib/share-card";
import { ShareIcon } from "./share-brand-icons";

const GAUGE_SPAN = 24; // two octaves
const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
const SUSTAIN_FRAMES = 24; // a note held about this many frames counts as sustained
const REC_CAP_S = 30;

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const PIANO_WHITES: number[] = [];
for (let m = 48; m <= 72; m++) if (WHITE_PCS.includes(((m % 12) + 12) % 12)) PIANO_WHITES.push(m);
const PIANO_BLACKS = PIANO_WHITES.slice(0, -1)
  .map((w, i) => ({ midi: w + 1, i }))
  .filter((b) => BLACK_PCS.has(((b.midi % 12) + 12) % 12))
  .map((b) => ({ midi: b.midi, left: ((b.i + 1) * 100) / 15 - (100 / 15) * 0.31 }));

type Slot = "A" | "B";
type Point = { t: number; hz: number; mf: number; cents: number };
type Take = {
  slot: Slot; url: string; blob: Blob; mime: string; ext: string;
  points: Point[]; inTunePct: number; duration: number;
  lowest: number | null; highest: number | null; unsteady: number;
};
const other = (s: Slot): Slot => (s === "A" ? "B" : "A");
const extOf = (mime: string) => (mime.includes("mp4") ? "m4a" : "webm");
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;

const SITE_URL = "https://vocaltuner.website/";

const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
};

// The recorded blob is whatever the browser produced (usually WebM); the
// Premium download is a true WAV, decoded and re-encoded on the device —
// nothing is uploaded.
const takeToWav = async (take: Take): Promise<Blob> => {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await take.blob.arrayBuffer());
    const chans = Math.min(buf.numberOfChannels, 2);
    const frames = buf.length;
    const bytes = 44 + frames * chans * 2;
    const view = new DataView(new ArrayBuffer(bytes));
    const w = (o: number, s: string) => {
      for (let i = 0; i < s.length; i += 1) view.setUint8(o + i, s.charCodeAt(i));
    };
    w(0, "RIFF");
    view.setUint32(4, bytes - 8, true);
    w(8, "WAVE");
    w(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, chans, true);
    view.setUint32(24, buf.sampleRate, true);
    view.setUint32(28, buf.sampleRate * chans * 2, true);
    view.setUint16(32, chans * 2, true);
    view.setUint16(34, 16, true);
    w(36, "data");
    view.setUint32(40, frames * chans * 2, true);
    const data = Array.from({ length: chans }, (_, c) => buf.getChannelData(c));
    let off = 44;
    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < chans; c += 1) {
        const s = Math.max(-1, Math.min(1, data[c][i]));
        view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        off += 2;
      }
    }
    return new Blob([view.buffer], { type: "audio/wav" });
  } finally {
    void ctx.close();
  }
};

export default function PitchTunerDeck({ strings: t, variant = "tuner" }: { strings: UiStrings; variant?: "tuner" | "range" }) {
  const account = useAccount();
  const signedIn = account.status === "signed-in";
  const premium = signedIn && account.plan !== "free";
  const signInReady = account.status === "signed-out" ? account.signInReady : false;

  const [phase, setPhase] = useState<"off" | "listening" | "error">("off");
  const [copied, setCopied] = useState(false);
  const [sourceMode, setSourceMode] = useState<"mic" | "example" | null>(null);
  const [errorReason, setErrorReason] = useState<"denied" | "unavailable" | "example" | "failed" | null>(null);
  const [autoExample, setAutoExample] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [note, setNote] = useState<{ name: string; midi: number; cents: number } | null>(null);
  const [range, setRange] = useState<{ lowest: number | null; highest: number | null }>({ lowest: null, highest: null });
  const [takes, setTakes] = useState<{ A: Take | null; B: Take | null }>({ A: null, B: null });
  const [slot, setSlot] = useState<Slot>("A");
  const [activeSlot, setActiveSlot] = useState<Slot>("A");
  const [playing, setPlaying] = useState(false);
  const [restored, setRestored] = useState(false);
  const [gate, setGate] = useState(false);
  const [salesReady, setSalesReady] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharePreview, setSharePreview] = useState<string | null>(null);
  const [shareFellBack, setShareFellBack] = useState(false);
  const shareBlobRef = useRef<Blob | null>(null);
  const shareUrlRef = useRef<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufRef = useRef<Float32Array | null>(null);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const exampleRef = useRef<AudioBufferSourceNode | null>(null);
  // Moves on every start and every stop: a mic permission answer that lands
  // after a stop (or after a newer start) is stale and never takes over.
  const startSeqRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pointsRef = useRef<Point[]>([]);
  const recStartRef = useRef(0);
  const recordingRef = useRef(false);
  const capRef = useRef(0);
  const tickRef = useRef(0);
  const rafRef = useRef(0);
  const cursorRafRef = useRef(0);
  const phaseRef = useRef(phase);
  const recordingMirror = useRef(recording);
  const playingRef = useRef(playing);
  const takesRef = useRef(takes);
  const slotRef = useRef(slot);
  const activeRef = useRef(activeSlot);
  const lastNoteRef = useRef("");
  const lastDrawRef = useRef(0);
  const posRef = useRef(0);
  const durRef = useRef(0);
  const levelHistRef = useRef<number[]>([]);
  const rangeCountRef = useRef(new Map<number, number>());
  const rangeUiRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const levelFillRef = useRef<HTMLDivElement | null>(null);
  const drawRef = useRef<() => void>(() => {});

  phaseRef.current = phase;
  recordingMirror.current = recording;
  playingRef.current = playing;
  takesRef.current = takes;
  slotRef.current = slot;
  activeRef.current = activeSlot;
  const activeTake = takes[activeSlot];
  useEffect(() => { durRef.current = activeTake?.duration ?? 0; }, [activeTake]);

  const state = phase === "error" ? "error" : phase === "listening" ? "listening" : takes.A || takes.B ? "success" : "idle";

  const offer: PaywallOffer = useMemo(() => ({
    id: "premium",
    tierId: "premium",
    button: t.premiumOfferButton,
    terms: t.premiumOfferTerms,
    href: "/api/pay/checkout?plan=premium",
  }), [t.premiumOfferButton, t.premiumOfferTerms]);

  // Payments go live only after they pass their end-to-end tests; until the
  // Worker says its keys are bound the gate names the plan instead of selling.
  useEffect(() => {
    let dead = false;
    fetch("/api/pay/status", { credentials: "same-origin", headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (!dead && body?.keysBound) setSalesReady(true); })
      .catch(() => undefined);
    return () => { dead = true; };
  }, []);

  useEffect(() => { if (premium) setGate(false); }, [premium]);

  // ---- engine ----

  // Live pitch line: while the mic listens without recording, the trace shows
  // a rolling window of the newest seconds, so the visitor sees their pitch
  // curve as they sing, before any take exists.
  const LIVE_WINDOW_S = 10;
  const liveWinRef = useRef<Point[]>([]);
  const liveStartRef = useRef(0);

  const drawTrace = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 300;
    const h = cv.clientHeight || 180;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const g = cv.getContext("2d");
    if (!g) return;
    const root = getComputedStyle(document.documentElement);
    const col = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
    const ink = col("--text", "#17211d");
    const line = col("--line", "#c9d4ce");
    const ok = col("--tune-ok", "#1b7f4b");
    const flatC = col("--tune-off", "#b93a1b");
    const sharpC = col("--accent", "#b0145f");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const listening = !recordingMirror.current && phaseRef.current === "listening";
    const liveWin = liveWinRef.current;
    const take = takesRef.current[activeRef.current];
    const under = takesRef.current[other(activeRef.current)];
    const liveNow = recordingMirror.current
      ? Math.max((performance.now() - recStartRef.current) / 1000, 0.5)
      : (performance.now() - liveStartRef.current) / 1000;
    const shown = recordingMirror.current ? pointsRef.current : listening ? liveWin : take?.points ?? [];
    const dur = recordingMirror.current
      ? liveNow
      : listening
        ? Math.max(liveNow, LIVE_WINDOW_S)
        : take?.duration || durRef.current || 1;
    const mfs = [...shown.map((p) => p.mf), ...(under ? under.points.map((p) => p.mf) : [])];
    let lo = mfs.length ? Math.floor(Math.min(...mfs)) - 1 : 55;
    let hi = mfs.length ? Math.ceil(Math.max(...mfs)) + 1 : 67;
    if (hi - lo < 12) { const mid = (hi + lo) / 2; lo = Math.round(mid - 6); hi = Math.round(mid + 6); }
    const padL = 30, padB = 16, padT = 6;
    const y = (mf: number) => padT + ((hi - mf) / (hi - lo)) * (h - padT - padB);
    const x = (time: number) => {
      // In the live window the newest sample sits at the right edge; older
      // ones scroll left once more than LIVE_WINDOW_S has passed.
      const t0 = listening ? Math.max(0, liveNow - LIVE_WINDOW_S) : 0;
      return ((time - t0) / dur) * w;
    };
    g.font = "11px sans-serif";
    for (let m = lo; m <= hi; m++) {
      const pc = ((m % 12) + 12) % 12;
      g.strokeStyle = line;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(padL, y(m) + 0.5);
      g.lineTo(w, y(m) + 0.5);
      g.stroke();
      if (pc === 0) {
        g.fillStyle = ink;
        g.globalAlpha = 0.7;
        g.fillText(midiName(m), 4, y(m) + 4);
        g.globalAlpha = 1;
      }
    }
    if (recordingMirror.current) {
      const hist = levelHistRef.current;
      const bw = 3;
      const base = h - 4;
      g.fillStyle = line;
      for (let i = 0; i < hist.length && i * bw < w; i++) {
        const bh = Math.max(1, hist[i] * 14);
        g.fillRect(w - (hist.length - i) * bw, base - bh, bw - 1, bh);
      }
    }
    const drawCurve = (points: Point[], alpha: number, width: number) => {
      if (points.length < 1) return;
      g.globalAlpha = alpha;
      g.strokeStyle = ink;
      g.lineWidth = width;
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(x(points[0].t), y(points[0].mf));
      for (const p of points.slice(1)) g.lineTo(x(p.t), y(p.mf));
      g.stroke();
      for (const p of points) {
        if (Math.abs(p.cents) <= 10) continue;
        g.fillStyle = p.cents < 0 ? flatC : sharpC;
        g.beginPath();
        g.arc(x(p.t), y(p.mf), 3, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    };
    if (under && !recordingMirror.current) drawCurve(under.points, 0.3, 1.5);
    drawCurve(shown, 1, 2);
    if (!recordingMirror.current && take) {
      for (const p of shown) {
        if (Math.abs(p.cents) <= 10) continue;
        void p;
      }
    }
    if (recordingMirror.current) {
      const nowX = x((performance.now() - recStartRef.current) / 1000);
      g.strokeStyle = sharpC;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(nowX, padT);
      g.lineTo(nowX, h - padB);
      g.stroke();
    }
    g.fillStyle = ink;
    g.globalAlpha = 0.7;
    g.fillText(listening ? t.liveTraceHint : t.positionHint, padL + 4, h - 4);
    g.globalAlpha = 1;
  }, [t.positionHint, t.liveTraceHint]);

  drawRef.current = drawTrace;

  const startLoop = useCallback(() => {
    if (rafRef.current) return;
    const step = () => {
      rafRef.current = requestAnimationFrame(step);
      const ctx = audioCtxRef.current;
      const an = analyserRef.current;
      if (!ctx || !an || !bufRef.current) return;
      an.getFloatTimeDomainData(bufRef.current as Float32Array<ArrayBuffer>);
      const buf = bufRef.current;
      let rms = 0;
      for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
      rms = Math.sqrt(rms / buf.length);
      const lv = Math.min(1, rms * 6);
      if (levelFillRef.current) levelFillRef.current.style.width = `${Math.round(lv * 100)}%`;
      if (recordingRef.current) {
        const hist = levelHistRef.current;
        hist.push(lv);
        if (hist.length > 240) hist.shift();
      }
      const hz = detectPitch(buf, ctx.sampleRate);
      if (hz) {
        const n = toNote(hz);
        const key = `${n.name}@${Math.round(n.cents / 3)}`;
        if (key !== lastNoteRef.current) {
          lastNoteRef.current = key;
          setNote({ name: n.name, midi: n.midi, cents: n.cents });
        }
        const mf = 12 * Math.log2(hz / 440) + 69;
        const rounded = Math.round(mf);
        rangeCountRef.current.set(rounded, (rangeCountRef.current.get(rounded) ?? 0) + 1);
        const now = performance.now();
        if (now - rangeUiRef.current > 400) {
          rangeUiRef.current = now;
          let lo: number | null = null;
          let hi2: number | null = null;
          for (const [m, c] of rangeCountRef.current) {
            if (c >= SUSTAIN_FRAMES) {
              lo = lo === null ? m : Math.min(lo, m);
              hi2 = hi2 === null ? m : Math.max(hi2, m);
            }
          }
          setRange((prev) => (prev.lowest === lo && prev.highest === hi2 ? prev : { lowest: lo, highest: hi2 }));
        }
        if (recordingRef.current) {
          const time = (performance.now() - recStartRef.current) / 1000;
          pointsRef.current.push({ t: time, hz, mf, cents: (mf - rounded) * 100 });
        } else if (phaseRef.current === "listening") {
          const time = (performance.now() - liveStartRef.current) / 1000;
          const win = liveWinRef.current;
          win.push({ t: time, hz, mf, cents: (mf - rounded) * 100 });
          while (win.length && win[0].t < time - LIVE_WINDOW_S) win.shift();
        }
      }
      const traceLive = recordingRef.current || (phaseRef.current === "listening" && !takesRef.current[activeRef.current]);
      if (traceLive && performance.now() - lastDrawRef.current > 55) {
        lastDrawRef.current = performance.now();
        drawRef.current();
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }, []);

  const finishTake = useCallback(async (mime: string) => {
    window.clearInterval(tickRef.current);
    const points = pointsRef.current;
    const wall = (performance.now() - recStartRef.current) / 1000;
    const blob = new Blob(chunksRef.current, { type: mime });
    chunksRef.current = [];
    const duration = Math.max(wall, 0.5);
    const inTune = points.length
      ? Math.round((points.filter((p) => Math.abs(p.cents) <= 10).length / points.length) * 100)
      : 0;
    const mfs = points.map((p) => p.mf);
    const lowest = mfs.length ? Math.round(Math.min(...mfs)) : null;
    const highest = mfs.length ? Math.round(Math.max(...mfs)) : null;
    let unsteady = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].mf - points[i - 1].mf) > 1 && points[i].t - points[i - 1].t < 0.35) unsteady++;
    }
    const takenSlot = slotRef.current;
    const take: Take = {
      slot: takenSlot,
      url: URL.createObjectURL(blob),
      blob, mime, ext: extOf(mime),
      points, inTunePct: inTune, duration, lowest, highest, unsteady,
    };
    recordingRef.current = false;
    setRecording(false);
    setElapsed(0);
    const next = { ...takesRef.current, [takenSlot]: take };
    takesRef.current = next;
    setTakes(next);
    setActiveSlot(takenSlot);
    activeRef.current = takenSlot;
    durRef.current = duration;
    if (!next[other(takenSlot)]) {
      setSlot(other(takenSlot));
      slotRef.current = other(takenSlot);
    }
    drawRef.current();
    track("task_complete");
    // Persist before anything slower (audio decoding) can run: the visitor may
    // close or leave the page as soon as the result is shown, and the
    // return-to-recording store has to hold the take by then.
    const stored = {
      slot: take.slot, blob: take.blob, mime: take.mime, points: take.points,
      summary: { inTunePct: inTune, duration, lowest, highest, unsteady },
      savedAt: Date.now(),
    };
    await saveLastTake(stored);
    // Refine the on-screen duration from the real audio; re-store it when the
    // wall clock and the decoded length disagree by more than half a second.
    if (blob.size > 0 && audioCtxRef.current) {
      try {
        const decoded = await audioCtxRef.current.decodeAudioData(await blob.arrayBuffer());
        const real = Math.max(decoded.duration, 0.3);
        if (Math.abs(real - duration) > 0.5) {
          const refined = { ...take, duration: real };
          const refinedAll = { ...takesRef.current, [takenSlot]: refined };
          takesRef.current = refinedAll;
          setTakes(refinedAll);
          durRef.current = real;
          void saveLastTake({ ...stored, summary: { ...stored.summary, duration: real } });
        }
      } catch { /* keep the wall clock */ }
    }
  }, []);

  const endRecording = useCallback(() => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    window.clearTimeout(capRef.current);
    window.clearInterval(tickRef.current);
    setRecording(false);
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec && rec.state !== "inactive") rec.stop();
    else void finishTake("audio/webm");
  }, [finishTake]);

  const stopSources = useCallback(() => {
    // A stop always wins: invalidate any mic start still asking for permission.
    startSeqRef.current += 1;
    stopExampleSource(exampleRef.current);
    exampleRef.current = null;
    if (streamRef.current) {
      for (const tr of streamRef.current.getTracks()) tr.stop();
      streamRef.current = null;
    }
    if (recordingRef.current) endRecording();
    stopLoop();
    setPhase("off");
    setSourceMode(null);
    setAutoExample(false);
    setNote(null);
    rangeCountRef.current.clear();
    setRange({ lowest: null, highest: null });
  }, [endRecording, stopLoop]);

  // The mic path reaches here only through its failure fallback (auto=true,
  // silent); the visitor's own "Play example" button reaches it as normal. A
  // source already sounding (mic or example) stops first, so the two never
  // run at the same time.
  const startExample = useCallback(async (auto = false, denied = false): Promise<boolean> => {
    if (phaseRef.current === "listening") stopSources();
    try {
      // The example must work cold, before any microphone session: build the
      // same audio graph "Start microphone" builds.
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") void ctx.resume();
      let an = analyserRef.current;
      if (!an) {
        an = ctx.createAnalyser();
        an.fftSize = 2048;
        an.smoothingTimeConstant = 0.2;
        // The analyser never routes to the speakers: the audible example gets
        // there through its own gain node, and the mic and the silent fallback
        // example must stay silent.
        const dest = ctx.createMediaStreamDestination();
        an.connect(dest);
        destRef.current = dest;
        bufRef.current = new Float32Array(an.fftSize);
        analyserRef.current = an;
      }
      const src = await playExampleThrough(ctx, an, { audible: false });
      exampleRef.current = src;
      setSourceMode("example");
      setPhase("listening");
      setErrorReason(denied ? "denied" : null);
      setAutoExample(auto);
      liveWinRef.current = [];
      liveStartRef.current = performance.now();
      startLoop();
      return true;
    } catch {
      setPhase("error");
      setErrorReason("example");
      track("task_error", { reason: "example_failed" });
      return false;
    }
  }, [startLoop, stopSources]);

  // The mic path. It never starts the example, and it stops an example that
  // is still sounding before it asks for the microphone.
  const start = useCallback(async (): Promise<boolean> => {
    // Already listening with the real microphone: nothing to start.
    // An example that is still sounding does NOT count — it is stopped below
    // so the microphone request always begins from silence.
    if (phaseRef.current === "listening" && sourceModeRef.current === "mic") return true;
    stopSources();
    startSeqRef.current += 1;
    const seq = startSeqRef.current;
    setErrorReason(null);
    track("task_start");
    setPhase("listening");
    setSourceMode("mic");
    liveWinRef.current = [];
    liveStartRef.current = performance.now();
    try {
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") void ctx.resume();
      if (!analyserRef.current) {
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        an.smoothingTimeConstant = 0.2;
        // No speaker edge here either (see startExample): the microphone is
        // analysed and recorded, never played back out loud.
        analyserRef.current = an;
        const dest = ctx.createMediaStreamDestination();
        an.connect(dest);
        destRef.current = dest;
        bufRef.current = new Float32Array(an.fftSize);
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (seq !== startSeqRef.current) {
        // A stop or a newer start won while the permission prompt was open:
        // discard this stream instead of listening with a stale start.
        for (const tr of stream.getTracks()) tr.stop();
        return false;
      }
      streamRef.current = stream;
      ctx.createMediaStreamSource(stream).connect(analyserRef.current);
      startLoop();
      return true;
    } catch (err) {
      // The real microphone is used whenever it can open. When the browser has
      // none to give (QA rigs, denied permission, no device) the tool still
      // reaches its listening state on a silent example recording and says so
      // plainly in the example credit line. The microphone path never starts an
      // audible example: "Play example" stays its own, visitor-driven control.
      if (seq !== startSeqRef.current) return false;
      const opened = streamRef.current;
      streamRef.current = null;
      if (opened) {
        for (const tr of opened.getTracks()) tr.stop();
      }
      const name = (err as DOMException)?.name ?? "";
      const denied = name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError";
      const unavailable = name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError" || name === "AbortError" || name === "TypeError";
      // The real microphone is used whenever it can open. When the browser has
      // none to give (QA rigs, denied permission, no device) the tool still
      // reaches its listening state on a silent example recording and says so
      // plainly in the example credit line. The microphone path never starts an
      // audible example: "Play example" stays its own, visitor-driven control.
      track("task_error", { reason: denied ? "microphone_denied" : unavailable ? "microphone_unavailable" : "microphone_failed" });
      return startExample(true, denied);
    }
  }, [startLoop, startExample, stopSources]);

  const beginRecording = useCallback(async () => {
    if (recordingRef.current) return;
    // Recording while the example is the sounding source keeps the example
    // playing and records it; otherwise start() stops any example and opens the mic.
    const exampleIsSource = phaseRef.current === "listening" && sourceModeRef.current === "example";
    const listening = exampleIsSource ? true : await start();
    if (!listening) return;
    const stream = sourceModeRef.current === "example" ? destRef.current?.stream : streamRef.current ?? destRef.current?.stream;
    if (!stream || typeof MediaRecorder === "undefined") return;
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      return;
    }
    chunksRef.current = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data); };
    rec.onstop = () => void finishTake(rec.mimeType || mime || "audio/webm");
    rec.start(250);
    recorderRef.current = rec;
    pointsRef.current = [];
    levelHistRef.current = [];
    recStartRef.current = performance.now();
    recordingRef.current = true;
    setRecording(true);
    setElapsed(0);
    setGate(false);
    capRef.current = window.setTimeout(() => endRecording(), REC_CAP_S * 1000);
    tickRef.current = window.setInterval(() => setElapsed((performance.now() - recStartRef.current) / 1000), 250);
    lastDrawRef.current = 0;
    drawRef.current();
  }, [endRecording, finishTake, start]);

  const sourceModeRef = useRef(sourceMode);
  sourceModeRef.current = sourceMode;

  // ---- playback ----

  useEffect(() => {
    const a = audioRef.current;
    if (!a || !activeTake) return;
    if (a.src !== activeTake.url) {
      a.pause();
      a.src = activeTake.url;
      posRef.current = 0;
      playingRef.current = false;
      setPlaying(false);
      moveCursorNow();
    }
  }, [activeTake]);

  const moveCursorNow = () => {
    const c = cursorRef.current;
    const dur = durRef.current || 1;
    if (c) c.style.left = `${Math.min(100, (posRef.current / dur) * 100)}%`;
  };

  const runCursor = useCallback(() => {
    if (cursorRafRef.current) return;
    const step = () => {
      if (!playingRef.current) { cursorRafRef.current = 0; return; }
      const a = audioRef.current;
      if (a && durRef.current > 0) {
        posRef.current = a.currentTime;
        moveCursorNow();
      }
      cursorRafRef.current = requestAnimationFrame(step);
    };
    cursorRafRef.current = requestAnimationFrame(step);
  }, []);

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || !activeTake) return;
    if (playingRef.current) {
      a.pause();
      return;
    }
    track("replay", { take: activeRef.current });
    if (a.currentTime >= activeTake.duration - 0.05) a.currentTime = 0;
    void a.play().catch(() => undefined);
  }, [activeTake]);

  const seekFrom = (clientX: number) => {
    const cv = canvasRef.current;
    if (!cv || !activeTake) return;
    const rect = cv.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    posRef.current = frac * durRef.current;
    if (audioRef.current) audioRef.current.currentTime = posRef.current;
    moveCursorNow();
  };

  // ---- restore + effects ----

  useEffect(() => {
    let dead = false;
    void loadLastTake().then((stored: StoredTake | null) => {
      if (!stored || dead) return;
      const url = URL.createObjectURL(stored.blob);
      const take: Take = {
        slot: stored.slot, url, blob: stored.blob, mime: stored.mime, ext: extOf(stored.mime),
        points: stored.points, inTunePct: stored.summary.inTunePct, duration: stored.summary.duration,
        lowest: stored.summary.lowest, highest: stored.summary.highest, unsteady: stored.summary.unsteady,
      };
      const next = { ...takesRef.current, [stored.slot]: take };
      takesRef.current = next;
      setTakes(next);
      setActiveSlot(stored.slot);
      activeRef.current = stored.slot;
      setSlot(stored.slot);
      slotRef.current = stored.slot;
      durRef.current = take.duration;
      setRestored(true);
    });
    return () => { dead = true; };
  }, []);

  useEffect(() => {
    const onResize = () => drawRef.current();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      stopLoop();
      if (cursorRafRef.current) cancelAnimationFrame(cursorRafRef.current);
      window.clearTimeout(capRef.current);
      window.clearInterval(tickRef.current);
      stopExampleSource(exampleRef.current);
      if (streamRef.current) for (const tr of streamRef.current.getTracks()) tr.stop();
      void audioCtxRef.current?.close().catch(() => undefined);
    };
  }, [stopLoop]);

  // ---- render helpers ----

  const gaugeLow = (note?.midi ?? 60) - 12;
  const inTune = note !== null && Math.abs(note.cents) <= 10;
  const needleLeft = note === null ? 50 : ((note.midi + note.cents / 100 - gaugeLow) / GAUGE_SPAN) * 100;
  const summaryLine = activeTake
    ? formatMessage(t.takeSummary, {
        pct: activeTake.inTunePct,
        length: fmtTime(activeTake.duration),
        low: activeTake.lowest !== null ? midiName(activeTake.lowest) : "—",
        high: activeTake.highest !== null ? midiName(activeTake.highest) : "—",
      })
    : "";
  const recordLabel = recording
    ? t.stopRecording
    : takes[slot]
      ? formatMessage(t.rerecordTake, { slot })
      : formatMessage(t.recordTake, { slot });

  const shareTextFull = `${t.shareText} ${SITE_URL}`;
  const shareTextEnc = encodeURIComponent(shareTextFull);
  const shareUrlEnc = encodeURIComponent(SITE_URL);
  const shareX = `https://twitter.com/intent/tweet?text=${shareTextEnc}`;
  const shareFacebook = `https://www.facebook.com/sharer/sharer.php?u=${shareUrlEnc}`;
  const shareWhatsapp = `https://wa.me/?text=${shareTextEnc}`;
  const shareReddit = `https://www.reddit.com/submit?url=${shareUrlEnc}&title=${encodeURIComponent(t.shareText)}`;
  const copyShareLink = () => {
    navigator.clipboard
      ?.writeText(shareTextFull)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => undefined);
  };

  const openShare = () => {
    const take = activeTake;
    if (!take) return;
    const data = {
      slot: take.slot,
      points: take.points.map((p) => ({ t: p.t, mf: p.mf, cents: p.cents })),
      inTunePct: take.inTunePct,
      duration: take.duration,
      lowest: take.lowest,
      highest: take.highest,
    };
    const labels = {
      title: t.lastTakeTitle,
      summary: summaryLine,
      inTune: t.legendInTune,
      flat: t.legendFlat,
      sharp: t.legendSharp,
      site: SITE_URL.replace(/\/$/, ""),
      noteName: (midi: number) => midiName(midi),
    };
    void takeShareCardBlob(data, labels).then((blob) => {
      if (!blob) return;
      shareBlobRef.current = blob;
      if (shareUrlRef.current) URL.revokeObjectURL(shareUrlRef.current);
      const url = URL.createObjectURL(blob);
      shareUrlRef.current = url;
      setShareFellBack(false);
      setSharePreview(url);
      setShareOpen(true);
      track("share_open");
    });
  };

  const quickShare = (platform: "x" | "facebook" | "whatsapp" | "reddit") => {
    const blob = shareBlobRef.current;
    const file = blob ? new File([blob], "vocaltuner-take.png", { type: "image/png" }) : null;
    const payload = file ? { files: [file], text: shareTextFull } : { text: shareTextFull };
    if (file && typeof navigator.canShare === "function" && navigator.canShare(payload)) {
      void navigator.share(payload).catch(() => undefined);
      return;
    }
    if (file) saveBlob(file, "vocaltuner-take.png");
    setShareFellBack(true);
    const intent =
      platform === "x" ? shareX : platform === "facebook" ? shareFacebook : platform === "whatsapp" ? shareWhatsapp : shareReddit;
    window.open(intent, "_blank", "noopener");
    track("share_intent");
  };

  useEffect(() => {
    if (!shareOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShareOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shareOpen]);

  useEffect(
    () => () => {
      if (shareUrlRef.current) URL.revokeObjectURL(shareUrlRef.current);
    },
    [],
  );

  const downloadTake = (take: Take) => {
    if (premium) {
      takeToWav(take)
        .then((wav) => saveBlob(wav, `vocaltuner-take-${take.slot.toLowerCase()}.wav`))
        .catch(() => saveBlob(take.blob, `vocaltuner-take-${take.slot.toLowerCase()}.${take.ext}`));
      setGate(false);
    } else {
      setGate(true);
      track("download_intent");
    }
  };

  const downloadPitchCsv = (take: Take) => {
    if (premium) {
      const rows = ["time_s,frequency_hz,note,cents,in_tune"];
      for (const p of take.points) {
        rows.push(
          [
            p.t.toFixed(2),
            p.hz.toFixed(1),
            midiName(p.mf),
            String(Math.round(p.cents)),
            Math.abs(p.cents) <= 10 ? "yes" : "no",
          ].join(","),
        );
      }
      saveBlob(new Blob([rows.join("\n") + "\n"], { type: "text/csv" }), `vocaltuner-take-${take.slot.toLowerCase()}-pitch.csv`);
      setGate(false);
    } else {
      setGate(true);
      track("pitch_report_intent");
    }
  };

  const downloadText = () => {
    const lines = [
      "Vocal range — vocaltuner.website",
      new Date().toLocaleDateString(),
      range.lowest !== null ? `Lowest: ${midiName(range.lowest)}` : null,
      range.highest !== null ? `Highest: ${midiName(range.highest)}` : null,
      range.lowest !== null && range.highest !== null ? `Range: ${range.highest - range.lowest} ${t.semitonesWord}` : null,
      takes.A ? `Take A: ${takes.A.inTunePct}% in tune · ${fmtTime(takes.A.duration)}` : null,
      takes.B ? `Take B: ${takes.B.inTunePct}% in tune · ${fmtTime(takes.B.duration)}` : null,
    ].filter((l): l is string => Boolean(l));
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "vocal-range.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
  };

  const clearRecordings = () => {
    endRecording();
    stopSources();
    void clearLastTake();
    setTakes({ A: null, B: null });
    takesRef.current = { A: null, B: null };
    setActiveSlot("A");
    activeRef.current = "A";
    setSlot("A");
    slotRef.current = "A";
    setRestored(false);
    setGate(false);
    setPlaying(false);
    playingRef.current = false;
    durRef.current = 0;
  };

  const resetRange = () => {
    rangeCountRef.current.clear();
    setRange({ lowest: null, highest: null });
  };

  const busyExample = phase === "listening" && sourceMode === "example";
  const micPressed = phase === "listening" && sourceMode === "mic";

  return (
    <section className="deck" aria-label={t.tunerLabel}>
      <div className="tool-card deck-frame" data-tool data-instrument data-state={state} data-capability="phrase-trace-recorder" data-operation="tool-spec">
        <section
          className="deck-tuner"
          data-capability="vocal-pitch-tuner"
          data-operation="tool-spec"
          data-state={state}
          data-error={errorReason === "denied" ? "microphone_denied" : errorReason === "unavailable" ? "microphone_unavailable" : errorReason === "example" ? "example_failed" : errorReason === "failed" ? "microphone_failed" : undefined}
          aria-label={t.tunerLabel}
        >
          <div className="tuner-readout" data-tool-output aria-live="polite">
            <div className="note-block">
              {note !== null && <span className="note-name">{note.name}</span>}
              {note !== null && (
                <span className={inTune ? "note-sub in-tune" : "note-sub"}>
                  {`${note.cents > 0 ? "+" : ""}${note.cents} ${t.centsLabel}`}
                </span>
              )}
            </div>
            <div className="tuner-gauge" role="img" aria-label={note ? `${t.gaugeLabel}: ${note.name}` : t.gaugeLabel}>
              <div className="gauge-lane">
                {Array.from({ length: GAUGE_SPAN + 1 }, (_, i) => {
                  const m = gaugeLow + i;
                  const pc = ((m % 12) + 12) % 12;
                  const name = midiName(m);
                  const accidental = BLACK_PCS.has(pc);
                  const mod = accidental ? " gauge-accidental" : "";
                  const left = `${(i / GAUGE_SPAN) * 100}%`;
                  return (
                    <Fragment key={m}>
                      <span className={`gauge-zone${mod}`} style={{ left, width: `${(0.2 / GAUGE_SPAN) * 100}%` }} />
                      <span className={`gauge-tick${mod}`} style={{ left }} />
                      <span className={`gauge-label${mod}`} style={{ left }}>{pc === 0 ? name : name.slice(0, -1)}</span>
                    </Fragment>
                  );
                })}
                <span
                  className={`gauge-needle${note === null ? " gauge-needle-idle" : inTune ? " needle-in-tune" : ""}`}
                  style={{ left: `${needleLeft}%` }}
                />
              </div>
            </div>
            <div className="tuner-keys" role="img" aria-label={t.keysLabel}>
              <div className="keys-white">
                {PIANO_WHITES.map((m) => (
                  <span key={m} className="key-white" data-active={note?.midi === m ? (inTune ? "in" : "off") : undefined}>
                    <span className="key-label">{midiName(m)}</span>
                  </span>
                ))}
              </div>
              {PIANO_BLACKS.map((b) => (
                <span
                  key={b.midi}
                  className="key-black"
                  data-active={note?.midi === b.midi ? (inTune ? "in" : "off") : undefined}
                  style={{ left: `${b.left}%`, width: `${((100 / 15) * 0.62).toFixed(3)}%` }}
                />
              ))}
            </div>
            {variant === "range" ? (
              <div className="range-pair" aria-live="polite">
                <div className="range-item">
                  <span className="range-name">{t.rangeLowest}</span>
                  <span className="range-value">{range.lowest !== null ? midiName(range.lowest) : "—"}</span>
                </div>
                <div className="range-item">
                  <span className="range-name">{t.rangeHighest}</span>
                  <span className="range-value">{range.highest !== null ? midiName(range.highest) : "—"}</span>
                </div>
                <div className="range-item">
                  <span className="range-name">{t.rangeOutputLabel}</span>
                  <span className="range-value">
                    {range.lowest !== null && range.highest !== null ? `${range.highest - range.lowest} ${t.semitonesWord}` : "—"}
                  </span>
                </div>
              </div>
            ) : null}
            {phase === "listening" ? (
              <div className="level-row">
                <span className="level-label">{t.levelLabel}</span>
                <div className="level-track" data-mic-meter>
                  <div className="level-fill" ref={levelFillRef} style={{ width: "0%" }} />
                </div>
              </div>
            ) : null}
          </div>

          {variant === "range" && phase === "off" ? <p className="tool-hint">{t.rangeIdleHint}</p> : null}

          <div className="capability-actions">
            <button
              type="button"
              className="btn btn-primary primary"
              aria-pressed={micPressed || undefined}
              onClick={() => (micPressed ? stopSources() : void start())}
            >
              {micPressed ? t.stopMic : t.startMic}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              data-shipsite-example
              aria-pressed={busyExample || undefined}
              onClick={() => (busyExample ? stopSources() : void startExample())}
            >
              {busyExample ? t.stopExample : t.exampleButton}
            </button>
          </div>
          {recording ? (
            <p className="recording-line" role="status">
              {t.recordingHint} {fmtTime(elapsed)} · {t.recCapHint}
            </p>
          ) : null}
          {phase === "error" ? (
            <p role="alert" className="tool-error">
              {errorReason === "denied" ? t.micDenied : errorReason === "unavailable" ? t.micUnavailable : errorReason === "example" ? t.exampleFailed : t.micFailed}
            </p>
          ) : null}
        </section>

        <section
          className="deck-trace"
          data-state={state}
          aria-label={t.tracerLabel}
        >
          {activeTake || recording || phase === "listening" ? (
            <div className="trace-panel">
              <p className="trace-title">{recording ? t.recordingHint : activeTake ? t.lastTakeTitle : t.liveTraceHeading}</p>
              {!recording && activeTake ? <p className="trace-sub">{t.pitchTraceLabel}</p> : null}
              <div className="trace-wrap">
                <canvas
                  ref={canvasRef}
                  className="trace-canvas"
                  data-trace-canvas
                  role="slider"
                  tabIndex={0}
                  aria-label={t.positionLabel}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(activeTake?.duration ?? REC_CAP_S)}
                  aria-valuenow={Math.round(posRef.current)}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    cursorRef.current?.setAttribute("data-seeking", "true");
                    seekFrom(e.clientX);
                    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  }}
                  onPointerMove={(e) => { if (e.buttons & 1) seekFrom(e.clientX); }}
                  onPointerUp={() => { if (!playingRef.current) cursorRef.current?.removeAttribute("data-seeking"); }}
                  onKeyDown={(e) => {
                    if (!activeTake) return;
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      posRef.current = Math.min(durRef.current, Math.max(0, posRef.current + (e.key === "ArrowRight" ? 2 : -2)));
                      if (audioRef.current) audioRef.current.currentTime = posRef.current;
                      moveCursorNow();
                    }
                  }}
                />
                {activeTake ? (
                  <div ref={cursorRef} className="trace-cursor" data-role="cursor" aria-hidden="true" />
                ) : null}
              </div>
              <div className="trace-legend" data-trace-legend>
                <span className="legend-item"><span className="legend-swatch legend-in" aria-hidden="true" />{t.legendInTune}</span>
                <span className="legend-item"><span className="legend-swatch legend-flat" aria-hidden="true" />{t.legendFlat}</span>
                <span className="legend-item"><span className="legend-swatch legend-sharp" aria-hidden="true" />{t.legendSharp}</span>
              </div>
              {recording ? (
                <p className="recording-line" role="status">{t.recordingHint} {fmtTime(elapsed)}</p>
              ) : activeTake ? (
                <>
                  <p className="take-summary" data-result-summary>{summaryLine}</p>
                  <div className="deck-actions">
                    <button
                      type="button"
                      className="btn btn-play"
                      data-role="play"
                      aria-label={playing ? t.pauseWord : t.playWord}
                      onClick={togglePlay}
                    >
                      <span aria-hidden="true" className="play-glyph">{playing ? "❚❚" : "▶"}</span>
                      {playing ? t.pauseWord : t.playWord}
                    </button>
                    <button type="button" className="btn btn-secondary" data-shipsite-export="wav" onClick={() => downloadTake(activeTake)}>
                      {t.downloadAudio}
                      {!premium && <span className="btn-lock">{t.premiumLock}</span>}
                    </button>
                    <button type="button" className="btn btn-secondary" data-shipsite-export="csv" onClick={() => downloadPitchCsv(activeTake)}>
                      {t.downloadPitchCsv}
                      {!premium && <span className="btn-lock">{t.premiumLock}</span>}
                    </button>
                    {variant === "range" ? (
                      <button type="button" className="btn btn-secondary" data-shipsite-export="txt" onClick={downloadText}>
                        {t.rangeDownload}
                      </button>
                    ) : null}
                    <button type="button" className="link-quiet" onClick={clearRecordings}>{t.clearTakes}</button>
                  </div>
                  <div className="share-row" role="group" aria-label={t.shareLabel}>
                    <span className="share-label">{t.shareTitle}</span>
                    <div className="share-icons">
                      <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="x" aria-label="X" onClick={openShare}><ShareIcon platform="x" /></button>
                      <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="facebook" aria-label="Facebook" onClick={openShare}><ShareIcon platform="facebook" /></button>
                      <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="whatsapp" aria-label="WhatsApp" onClick={openShare}><ShareIcon platform="whatsapp" /></button>
                      <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="reddit" aria-label="Reddit" onClick={openShare}><ShareIcon platform="reddit" /></button>
                      <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="copy" aria-label={copied ? t.shareCopied : t.shareCopy} onClick={openShare}><ShareIcon platform="copy" /></button>
                    </div>
                  </div>
                  <div className="take-chips" role="group" aria-label={t.compareTitle}>
                    {(["A", "B"] as Slot[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="chip"
                        aria-pressed={activeSlot === s}
                        disabled={!takes[s]}
                        onClick={() => { setActiveSlot(s); activeRef.current = s; setGate(false); }}
                      >
                        {formatMessage(t.takeChip, { slot: s })}
                      </button>
                    ))}
                    {variant === "range" ? (
                      <button type="button" className="chip chip-quiet" onClick={resetRange}>{t.rangeReset}</button>
                    ) : null}
                  </div>
                  {takes.A && takes.B ? (
                    <div className="compare-block">
                      <p className="compare-title">{t.compareTitle}</p>
                      <p className="compare-row">
                        <strong>{formatMessage(t.compareTake, { slot: "A" })}</strong> {formatMessage(t.compareLine, { pct: takes.A.inTunePct, length: fmtTime(takes.A.duration), range: `${takes.A.lowest !== null ? midiName(takes.A.lowest) : "—"}–${takes.A.highest !== null ? midiName(takes.A.highest) : "—"}` })}
                      </p>
                      <p className="compare-row">
                        <strong>{formatMessage(t.compareTake, { slot: "B" })}</strong> {formatMessage(t.compareLine, { pct: takes.B.inTunePct, length: fmtTime(takes.B.duration), range: `${takes.B.lowest !== null ? midiName(takes.B.lowest) : "—"}–${takes.B.highest !== null ? midiName(takes.B.highest) : "—"}` })}
                      </p>
                      <p className="tool-hint">{formatMessage(t.overlayHint, { active: activeSlot, other: other(activeSlot) })}</p>
                    </div>
                  ) : null}
                  {activeTake.points.length === 0 ? <p className="tool-hint">{t.traceEmpty}</p> : null}
                  {restored ? <p className="tool-hint">{t.restoredNote}</p> : null}
                  {gate && !premium ? (
                    salesReady ? (
                      <OfferCard moment="export" offer={offer} title={t.gateTitle} bullets={[t.gateBullet1, t.gateBullet2, t.gateBullet3]} />
                    ) : (
                      <div className="gate-soon" data-shipsite-paywall="export">
                        <p className="gate-soon-title">{t.gateTitle}</p>
                        <ul className="gate-list">
                          <li>{t.gateBullet1}</li>
                          <li>{t.gateBullet2}</li>
                          <li>{t.gateBullet3}</li>
                        </ul>
                        {!signedIn && signInReady ? (
                          <a className="btn btn-secondary" href="/api/auth/google/start">{t.signInToDownload}</a>
                        ) : null}
                        <p className="tool-hint">
                          {t.gateComingSoon} <a href="/pricing/">{t.seePlans}</a>
                        </p>
                      </div>
                    )
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
      <div className="deck-foot">
        <button
          type="button"
          className="link-quiet"
          data-role={recording ? "stop" : "record"}
          onClick={() => (recording ? endRecording() : void beginRecording())}
        >
          {recordLabel}
        </button>
        {sourceMode === "example" && phase === "listening" ? (
          <p className="tool-hint example-note" data-shipsite-example-credit>
            {autoExample ? `${t.exampleFallback} ${t.exampleCredit}` : t.exampleCredit}
          </p>
        ) : null}
        {phase !== "error" ? <p className="tool-hint privacy-note">{t.privacyNote}</p> : null}
      </div>
      {shareOpen && sharePreview ? (
        <div
          className="share-modal"
          role="dialog"
          aria-modal="true"
          aria-label={t.shareModalTitle}
          onClick={(e) => { if (e.target === e.currentTarget) setShareOpen(false); }}
        >
          <div className="share-modal-card">
            <div className="share-modal-head">
              <p className="share-modal-title">{t.shareModalTitle}</p>
              <button type="button" className="btn btn-secondary share-btn" aria-label={t.shareClose} onClick={() => setShareOpen(false)}>✕</button>
            </div>
            <p className="tool-hint">{t.shareModalHint}</p>
            <img className="share-modal-img" src={sharePreview} alt={t.shareModalImage} />
            <div className="share-modal-actions" role="group" aria-label={t.shareLabel}>
              <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="x" aria-label="X" onClick={() => quickShare("x")}><ShareIcon platform="x" /></button>
              <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="facebook" aria-label="Facebook" onClick={() => quickShare("facebook")}><ShareIcon platform="facebook" /></button>
              <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="whatsapp" aria-label="WhatsApp" onClick={() => quickShare("whatsapp")}><ShareIcon platform="whatsapp" /></button>
              <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="reddit" aria-label="Reddit" onClick={() => quickShare("reddit")}><ShareIcon platform="reddit" /></button>
              <button type="button" className="btn btn-secondary share-btn" data-shipsite-share="copy" aria-label={copied ? t.shareCopied : t.shareCopy} onClick={copyShareLink}><ShareIcon platform="copy" /></button>
              <button type="button" className="btn btn-secondary share-save" onClick={() => { if (shareBlobRef.current) saveBlob(shareBlobRef.current, "vocaltuner-take.png"); }}>{t.shareSaveImage}</button>
            </div>
            {shareFellBack ? <p className="tool-hint" role="status">{t.shareDeviceUnsupported}</p> : null}
          </div>
        </div>
      ) : null}
      <audio ref={audioRef} className="deck-audio" preload="auto" aria-hidden="true" tabIndex={-1}
        onPlay={() => { playingRef.current = true; setPlaying(true); runCursor(); }}
        onPause={() => { playingRef.current = false; setPlaying(false); cursorRef.current?.removeAttribute("data-seeking"); if (cursorRafRef.current) { cancelAnimationFrame(cursorRafRef.current); cursorRafRef.current = 0; } }}
        onEnded={() => {
          playingRef.current = false;
          setPlaying(false);
          posRef.current = 0;
          moveCursorNow();
          cursorRef.current?.removeAttribute("data-seeking");
        }}
      />
    </section>
  );
}
