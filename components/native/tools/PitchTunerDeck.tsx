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
import { analyzeBuffer, decodeAudio, encodeWav, fmtSecs, looksLikeAudio, tuneBuffer, type TuneAnalysis, type TuneResult, type TuneSettings } from "@/lib/tune";
import { buildShareIntent, drawTakeShareCard, ShareGlyph, type SharePlatform } from "@/lib/take-card";
import { Dropzone, PrimaryAction } from "@/components/Layout";
import { LimitCard, type PaywallOffer } from "@/components/Paywall";
import { track } from "@/lib/shipsite-events";

const GAUGE_SPAN = 24; // two octaves
const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
const SUSTAIN_FRAMES = 24; // a note held about this many frames counts as sustained
const REC_CAP_S = 30;
const FREE_FILE_S = 3 * 60; // the free tuner's file length
const PAID_FILE_S = 10 * 60; // Pro's file length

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

export default function PitchTunerDeck({ strings: t, variant = "tuner" }: { strings: UiStrings; variant?: "tuner" | "range" }) {
  const [phase, setPhase] = useState<"off" | "listening" | "error">("off");
  const [sourceMode, setSourceMode] = useState<"mic" | "example" | null>(null);
  const [autoExample, setAutoExample] = useState(false);
  const [errorReason, setErrorReason] = useState<"denied" | "failed" | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [note, setNote] = useState<{ name: string; midi: number; cents: number } | null>(null);
  const [range, setRange] = useState<{ lowest: number | null; highest: number | null }>({ lowest: null, highest: null });
  const [takes, setTakes] = useState<{ A: Take | null; B: Take | null }>({ A: null, B: null });
  const [slot, setSlot] = useState<Slot>("A");
  const [activeSlot, setActiveSlot] = useState<Slot>("A");
  const [playing, setPlaying] = useState(false);
  const [restored, setRestored] = useState(false);
  const [selling, setSelling] = useState(false);
  // File lane (vocal-pitch-tuner): the chosen recording, its settings, the
  // tuning job and its corrected result.
  const [src, setSrc] = useState<{ name: string; url: string; duration: number; buffer: AudioBuffer } | null>(null);
  const [srcReading, setSrcReading] = useState(false);
  const [srcError, setSrcError] = useState<string | null>(null);
  const [limitLen, setLimitLen] = useState<number | null>(null);
  const [keyNote, setKeyNote] = useState("C");
  const [scale, setScale] = useState<"major" | "minor">("major");
  const [strength, setStrength] = useState(80);
  const [speed, setSpeed] = useState(20);
  const [job, setJob] = useState<{ stage: string; pct: number } | null>(null);
  const [tuned, setTuned] = useState<{ url: string; blob: Blob; analysis: TuneAnalysis; result: TuneResult } | null>(null);
  const [lanePlay, setLanePlay] = useState<"original" | "tuned" | null>(null);
  const [lanePos, setLanePos] = useState(0);
  const [laneOver, setLaneOver] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState<SharePlatform | null>(null);
  const [shareCard, setShareCard] = useState<{ url: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const laneAudioRef = useRef<HTMLAudioElement | null>(null);
  const analysisRef = useRef<TuneAnalysis | null>(null);
  const rerunTimerRef = useRef(0);
  const jobRef = useRef(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufRef = useRef<Float32Array | null>(null);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const exampleRef = useRef<AudioBufferSourceNode | null>(null);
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

  // Range variant: the live readout is this page's finished result, so a live
  // session reports success; the home tuner keeps "listening" (its spec).
  const [openingMic, setOpeningMic] = useState(false);
  const liveState = variant === "range" ? "success" : "listening";
  const state = openingMic ? "processing" : srcError ? "error" : job ? "processing" : phase === "error" ? "error" : phase === "listening" ? liveState : takes.A || takes.B || tuned ? "success" : "idle";

  const offer: PaywallOffer = useMemo(() => ({
    id: "pro-intro",
    tierId: "pro",
    button: t.premiumOfferButton,
    terms: t.premiumOfferTerms,
    href: "/api/pay/checkout?plan=pro",
  }), [t.premiumOfferButton, t.premiumOfferTerms]);

  // Payments go live only after they pass their end-to-end tests; until the
  // Worker says its keys are bound the limit names the plan instead of selling.
  useEffect(() => {
    let dead = false;
    fetch("/api/pay/status", { credentials: "same-origin", headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (!dead && body?.keysBound) setSelling(true); })
      .catch(() => undefined);
    return () => { dead = true; };
  }, []);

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
    setNote(null);
    rangeCountRef.current.clear();
    setRange({ lowest: null, highest: null });
  }, [endRecording, stopLoop]);

  const startExample = useCallback(async (auto: boolean, denied = false): Promise<boolean> => {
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
        an.connect(ctx.destination);
        const dest = ctx.createMediaStreamDestination();
        an.connect(dest);
        destRef.current = dest;
        bufRef.current = new Float32Array(an.fftSize);
        analyserRef.current = an;
      }
      const src = await playExampleThrough(ctx, an, { audible: false });
      exampleRef.current = src;
      setSourceMode("example");
      setAutoExample(auto);
      setPhase("listening");
      setErrorReason(null);
      liveWinRef.current = [];
      liveStartRef.current = performance.now();
      startLoop();
      return true;
    } catch {
      setPhase("error");
      setErrorReason(denied ? "denied" : "failed");
      track("task_error", { reason: denied ? "microphone_denied" : "microphone_failed" });
      return false;
    }
  }, [startLoop]);

  const start = useCallback(async (): Promise<boolean> => {
    if (phaseRef.current === "listening") return true;
    setErrorReason(null);
    track("task_start");
    if (variant === "range") setOpeningMic(true);
    else setPhase("listening");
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
        an.connect(ctx.destination);
        analyserRef.current = an;
        const dest = ctx.createMediaStreamDestination();
        an.connect(dest);
        destRef.current = dest;
        bufRef.current = new Float32Array(an.fftSize);
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      ctx.createMediaStreamSource(stream).connect(analyserRef.current);
      if (variant === "range") setPhase("listening");
      startLoop();
      return true;
    } catch (err) {
      streamRef.current = null;
      const name = (err as DOMException)?.name ?? "";
      const denied = name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError" || typeof navigator.mediaDevices === "undefined";
      if (variant === "range") {
        setPhase("error");
        setErrorReason(denied ? "denied" : "failed");
        track("task_error", { reason: denied ? "microphone_denied" : "microphone_failed" });
        return false;
      }
      return startExample(true, denied);
    } finally {
      if (variant === "range") setOpeningMic(false);
    }
  }, [startExample, startLoop, variant]);

  const beginRecording = useCallback(async () => {
    if (recordingRef.current) return;
    const listening = await start();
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
  // ---- file lane: tune an uploaded recording on the device ----

  const pickFile = (file: File) => {
    setSrcError(null);
    setLimitLen(null);
    setExported(null);
    setShareOpen(null);
    analysisRef.current = null;
    if (!looksLikeAudio(file)) {
      setSrcError(t.fileNotAudio);
      return;
    }
    setSrcReading(true);
    decodeAudio(file)
      .then((buffer) => {
        setSrcReading(false);
        if (buffer.duration > FREE_FILE_S) {
          setLimitLen(buffer.duration);
          return;
        }
        setTuned((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return null;
        });
        setSrc({ name: file.name, url: URL.createObjectURL(file), duration: buffer.duration, buffer });
      })
      .catch(() => {
        setSrcReading(false);
        setSrcError(t.fileDecodeError);
      });
  };

  const runTune = async () => {
    if (!src || srcReading || jobRef.current) return;
    const settings: TuneSettings = {
      key: keyNote,
      scale,
      strength: Number.isFinite(strength) ? Math.min(100, Math.max(0, strength)) : 80,
      speed: Number.isFinite(speed) && speed >= 1 ? Math.min(100, Math.max(1, speed)) : 20,
    };
    setExported(null);
    jobRef.current = true;
    try {
      setJob({ stage: t.stageAnalyzing, pct: 4 });
      let analysis = analysisRef.current;
      if (!analysis) {
        analysis = await analyzeBuffer(src.buffer, settings, (p) => setJob({ stage: t.stageAnalyzing, pct: Math.round(4 + p * 36) }));
        analysisRef.current = analysis;
      }
      const stage = formatMessage(t.stageTuning, { key: keyNote, scale: scale === "major" ? t.scaleMajor : t.scaleMinor });
      setJob({ stage, pct: 42 });
      const result = await tuneBuffer(src.buffer, settings, analysis, (p) => setJob({ stage, pct: Math.round(42 + p * 52) }));
      setJob({ stage: t.stageFinishing, pct: 96 });
      const blob = encodeWav(result.channels, result.sampleRate);
      const url = URL.createObjectURL(blob);
      setTuned((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url, blob, analysis, result };
      });
      setJob(null);
    } catch {
      setJob(null);
      setSrcError(t.exportFailed);
    } finally {
      jobRef.current = false;
    }
  };

  // A setting that changes the result updates it in place: with a result on
  // screen a change re-tunes after a short settle, without a new submit.
  const rerun = (freshAnalysis: boolean) => {
    if (!src || !tuned) return;
    if (freshAnalysis) analysisRef.current = null;
    window.clearTimeout(rerunTimerRef.current);
    rerunTimerRef.current = window.setTimeout(() => {
      if (jobRef.current) { rerun(freshAnalysis); return; }
      void runTune();
    }, 700);
  };

  const toggleLanePlay = (which: "original" | "tuned") => {
    const el = laneAudioRef.current;
    if (!el) return;
    if (lanePlay === which) {
      el.pause();
      return;
    }
    const url = which === "original" ? src?.url : tuned?.url;
    if (!url) return;
    if (el.src !== url) el.src = url;
    el.currentTime = 0;
    setLanePos(0);
    el.play().catch(() => setLanePlay(null));
  };

  const seekLane = (value: number) => {
    const el = laneAudioRef.current;
    if (!el) return;
    el.currentTime = value;
    setLanePos(value);
  };

  const exportTuned = () => {
    if (!tuned) return;
    const a = document.createElement("a");
    a.href = tuned.url;
    a.download = `vocaltuner-${keyNote.toLowerCase().replace("#", "sharp")}-${scale}-tuned.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setExported(formatMessage(t.exportedNote, { name: a.download }));
    track("download_intent");
  };

  const tuneThisTake = () => {
    const take = takes[activeSlot];
    if (!take) return;
    pickFile(new File([take.blob], `vocaltuner-take-${take.slot.toLowerCase()}.${take.ext}`, { type: take.mime }));
  };

  const copyShare = () => {
    const origin = `${window.location.origin}/`;
    const text = `${shareLine} ${origin}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false));
    } else {
      setCopied(false);
    }
  };

  // The share card is drawn from the take on demand, locally, when a platform
  // icon is pressed — nothing uploads.
  useEffect(() => {
    if (!shareOpen || !activeTake) return;
    const canvas = drawTakeShareCard({
      pct: activeTake.inTunePct,
      low: activeTake.lowest !== null ? midiName(activeTake.lowest) : "—",
      high: activeTake.highest !== null ? midiName(activeTake.highest) : "—",
      length: fmtTime(activeTake.duration),
      points: activeTake.points,
    });
    canvas.toBlob((blob) => {
      if (!blob) return;
      setShareCard((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url: URL.createObjectURL(blob), name: "vocaltuner-take.png" };
      });
    }, "image/png");
  }, [shareOpen, activeTake]);

  const shareLabels: Record<Exclude<SharePlatform, "copy">, string> = {
    x: t.shareX,
    facebook: t.shareFacebook,
    whatsapp: t.shareWhatsApp,
    reddit: t.shareReddit,
  };

  const shareLine = activeTake
    ? formatMessage(t.shareLine, {
        pct: activeTake.inTunePct,
        low: activeTake.lowest !== null ? midiName(activeTake.lowest) : "—",
        high: activeTake.highest !== null ? midiName(activeTake.highest) : "—",
      })
    : "";

  const laneNotes = tuned?.analysis.notes ?? [];
  const laneLo = laneNotes.length ? Math.floor(Math.min(...laneNotes.map((n) => n.midi))) - 1 : 48;
  const laneHi = laneNotes.length ? Math.ceil(Math.max(...laneNotes.map((n) => n.midi))) + 1 : 60;

  const recordLabel = recording
    ? t.stopRecording
    : takes[slot]
      ? formatMessage(t.rerecordTake, { slot })
      : formatMessage(t.recordTake, { slot });

  const downloadTake = (take: Take) => {
    const a = document.createElement("a");
      a.href = take.url;
      a.download = `vocaltuner-take-${take.slot.toLowerCase()}.${take.ext}`;
      document.body.appendChild(a);
      a.click();
    a.remove();
    track("download_intent");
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
          data-capability={variant === "range" ? "live-mic-tuner" : "vocal-pitch-tuner"}
          data-operation="tool-spec"
          data-state={state}
          data-error={errorReason === "denied" ? "microphone_denied" : errorReason === "failed" ? "microphone_failed" : undefined}
          aria-label={t.tunerLabel}
        >
          {variant !== "range" ? (
          <section className="tune-lane" aria-label={t.laneTitle}>
            <h2 className="lane-title">{t.laneTitle}</h2>
            <div
              className="lane-drop"
              onDragOver={(e) => { e.preventDefault(); setLaneOver(true); }}
              onDragLeave={() => setLaneOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setLaneOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) pickFile(file);
              }}
            >
              <Dropzone
                over={laneOver}
                file={<input type="file" accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm" data-tool-input="vfile" onChange={(e) => { const f = e.target.files?.[0]; if (f) pickFile(f); }} />}
                choose={t.fileChoose}
              >
                <p className="lane-hint">{src ? `${src.name} · ${fmtSecs(src.duration)} — ${t.sourceReadyLabel}` : t.fileDropHint}</p>
              </Dropzone>
            </div>
            <p className="tool-hint">{formatMessage(t.fileFormats, { mins: 3 })}</p>
            {srcReading ? <p className="tool-hint" role="status">{t.processingLabel}</p> : null}
            {srcError ? <p className="tool-error" role="alert">{srcError}</p> : null}
            {limitLen !== null ? (
              selling ? (
                <LimitCard
                  offer={offer}
                  title={formatMessage(t.limitCardTitle, { len: fmtSecs(limitLen), mins: 3 })}
                  limit={{ free: 3, paid: 10, unit: "minute" }}
                  freeLabel={t.planFree}
                  paidLabel={t.planPro}
                  workaround={t.trimWorkaround}
                />
              ) : (
                <div className="limit-plain">
                  <p className="tool-error" role="alert">{formatMessage(t.limitCardTitle, { len: fmtSecs(limitLen), mins: 3 })}</p>
                  <p className="tool-hint">{formatMessage(t.fileTooLong, { len: fmtSecs(limitLen), mins: 3 })} {t.trimWorkaround}</p>
                </div>
              )
            ) : null}
            <div className="lane-settings">
              <label className="lane-field">
                <span>{t.keyLabel}</span>
                <select data-tool-input="vkey" value={keyNote} onChange={(e) => { setKeyNote(e.target.value); rerun(true); }}>
                  {["C", "G", "A", "E"].map((k) => (<option key={k} value={k}>{k}</option>))}
                </select>
              </label>
              <label className="lane-field">
                <span>{t.scaleLabel}</span>
                <select data-tool-input="vscale" value={scale} onChange={(e) => { setScale(e.target.value === "minor" ? "minor" : "major"); rerun(true); }}>
                  <option value="major">{t.scaleMajor}</option>
                  <option value="minor">{t.scaleMinor}</option>
                </select>
              </label>
              <label className="lane-field">
                <span>{t.strengthLabel} <output>{Number.isFinite(strength) ? strength : 80}</output></span>
                <input type="number" min={0} max={100} value={strength} data-tool-input="vstr" onChange={(e) => { const v = Number(e.target.value); if (!Number.isNaN(v)) { setStrength(v); rerun(false); } }} />
              </label>
              <label className="lane-field">
                <span>{t.speedLabel} <output>{Number.isFinite(speed) && speed >= 1 ? speed : 20}</output></span>
                <input type="number" min={1} max={100} value={speed} data-tool-input="vspd" onChange={(e) => { const v = Number(e.target.value); if (!Number.isNaN(v)) { setSpeed(v); rerun(false); } }} />
              </label>
            </div>
            <PrimaryAction
              aria-disabled={!src || srcReading || !!job ? true : undefined}
              onClick={() => { if (!src || srcReading || jobRef.current) return; void runTune(); }}
              hint={!src && !srcReading ? t.tuneNotReady : undefined}
            >
              {job ? t.processingLabel : src ? t.tuneIt : t.tuneNotReady}
            </PrimaryAction>
            {job ? (
              <div className="tune-progress" role="progressbar" aria-valuenow={job.pct} aria-valuemin={0} aria-valuemax={100} aria-label={job.stage}>
                <div className="progress-track" aria-hidden="true"><div className="progress-fill" style={{ width: `${job.pct}%` }} /></div>
                <p className="tool-hint" aria-hidden="true">{job.stage}</p>
              </div>
            ) : null}
            {tuned && src ? (
              <div className="tune-result" data-tool-output="tuned">
                <p className="take-summary">
                  {formatMessage(t.tunedSummary, { n: tuned.analysis.notes.length, cents: Math.round(tuned.analysis.avgAbsCents), pct: tuned.analysis.inTunePct })}
                </p>
                {tuned.analysis.lowest !== null && tuned.analysis.highest !== null ? (
                  <p className="tool-hint">{formatMessage(t.tunedRangeLine, { low: midiName(tuned.analysis.lowest), high: midiName(tuned.analysis.highest) })}</p>
                ) : null}
                {laneNotes.length ? (
                  <div className="pitch-lane" role="img" aria-label={t.laneAriaLabel}>
                    {laneNotes.slice(0, 140).map((n, i) => {
                      const left = (n.t / Math.max(tuned.analysis.duration, 0.1)) * 100;
                      const width = Math.max((n.dur / Math.max(tuned.analysis.duration, 0.1)) * 100, 1.4);
                      const bottom = ((n.midi - laneLo) / Math.max(laneHi - laneLo, 1)) * 78;
                      const tone = Math.abs(n.targetCents) <= 10 ? "lane-note-in" : n.targetCents < 0 ? "lane-note-flat" : "lane-note-sharp";
                      return (
                        <div key={i} className={`lane-note ${tone}`} style={{ left: `${left}%`, width: `${width}%`, bottom: `${bottom}%` }}>
                          <span className="lane-note-name">{n.name}</span>
                          <span className="lane-note-cents">{n.cents > 0 ? `+${Math.round(n.cents)}` : Math.round(n.cents)}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="tool-hint">{t.fileNoNotes}</p>
                )}
                <audio
                  ref={laneAudioRef}
                  className="deck-audio"
                  preload="auto"
                  aria-hidden="true"
                  tabIndex={-1}
                  onPlay={() => setLanePlay(src && laneAudioRef.current?.src === src.url ? "original" : "tuned")}
                  onPause={() => setLanePlay(null)}
                  onEnded={() => { setLanePlay(null); setLanePos(0); }}
                  onTimeUpdate={() => setLanePos(laneAudioRef.current?.currentTime ?? 0)}
                />
                <div className="deck-actions">
                  <button type="button" className="btn btn-play" aria-pressed={lanePlay === "original" || undefined} onClick={() => toggleLanePlay("original")}>
                    <span aria-hidden="true" className="play-glyph">{lanePlay === "original" ? "❚❚" : "▶"}</span>
                    {lanePlay === "original" ? t.pauseWord : t.playOriginal}
                  </button>
                  <button type="button" className="btn btn-play" aria-pressed={lanePlay === "tuned" || undefined} onClick={() => toggleLanePlay("tuned")}>
                    <span aria-hidden="true" className="play-glyph">{lanePlay === "tuned" ? "❚❚" : "▶"}</span>
                    {lanePlay === "tuned" ? t.pauseWord : t.playTuned}
                  </button>
                  <button type="button" className="btn btn-primary" data-shipsite-export="wav" onClick={exportTuned}>{t.exportWav}</button>
                </div>
                {lanePlay ? (
                  <label className="lane-seek">
                    <span className="tool-hint">{t.positionLabel} {fmtSecs(lanePos)} / {fmtSecs(tuned.analysis.duration)}</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(tuned.analysis.duration, 0.1)}
                      step={0.1}
                      value={Math.min(lanePos, tuned.analysis.duration)}
                      aria-label={t.positionLabel}
                      onChange={(e) => seekLane(Number(e.target.value))}
                    />
                  </label>
                ) : null}
                {exported ? <p className="tool-hint" role="status">{exported}</p> : null}
              </div>
            ) : null}
            <p className="tool-hint lane-live">{t.orSingLive}</p>
          </section>
          ) : null}
          <div className="tuner-readout" data-tool-output={phase !== "error" ? true : undefined} aria-live="polite">
            <div className="note-block">
              {variant === "range" && phase === "listening" && !note && <span className="note-sub">Sing a steady note to see pitch in cents.</span>}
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
            {variant === "range" ? (
              <select aria-label="Microphone" data-tool-input="mic" defaultValue="default">
                <option value="default">Default microphone</option>
              </select>
            ) : null}
            <button
              type="button"
              className="btn btn-primary primary"
              disabled={openingMic}
              aria-pressed={micPressed || undefined}
              onClick={() => (micPressed ? stopSources() : void start())}
            >
              {openingMic ? "Opening microphone…" : micPressed ? t.stopMic : t.startMic}
            </button>
          </div>
          {recording ? (
            <p className="recording-line" role="status">
              {t.recordingHint} {fmtTime(elapsed)} · {t.recCapHint}
            </p>
          ) : null}
          {phase === "error" ? (
            <p role="alert" className="tool-error" data-tool-output>
              {errorReason === "denied" ? t.micDenied : t.micFailed}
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
              <p className="trace-title">{recording ? t.recordingHint : activeTake ? t.traceTitle : t.liveTraceTitle}</p>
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
                    </button>
                    {variant === "range" ? (
                      <button type="button" className="btn btn-secondary" data-shipsite-export="txt" onClick={downloadText}>
                        {t.rangeDownload}
                      </button>
                    ) : null}
                    <button type="button" className="link-quiet" onClick={clearRecordings}>{t.clearTakes}</button>
                  </div>
                  <div className="take-chips" role="group" aria-label={t.compareTitle}>
                    {(["A", "B"] as Slot[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="chip"
                        aria-pressed={activeSlot === s}
                        disabled={!takes[s]}
                        onClick={() => { setActiveSlot(s); activeRef.current = s; }}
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
                  {activeTake ? (
                    <button type="button" className="link-quiet" onClick={tuneThisTake}>{t.tuneThisTake}</button>
                  ) : null}
                  {activeTake ? (
                    <div className="share-row" role="group" aria-label={t.shareTitle}>
                      <span className="share-row-label">{t.shareTitle}</span>
                      {([["x", t.shareX], ["facebook", t.shareFacebook], ["whatsapp", t.shareWhatsApp], ["reddit", t.shareReddit], ["copy", t.shareCopy]] as const).map(([p, label]) => (
                        <button key={p} type="button" className="share-icon" aria-label={label} onClick={() => { setCopied(false); setShareOpen(shareOpen === p ? null : p); }}>
                          <ShareGlyph platform={p} />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {shareOpen && activeTake ? (
                    <div className="share-panel">
                      {shareCard ? (
                        <img className="share-card-img" src={shareCard.url} alt={t.shareCardAlt} width={600} height={315} />
                      ) : (
                        <p className="tool-hint" role="status">{t.processingLabel}</p>
                      )}
                      <div className="share-panel-actions">
                        {shareOpen === "copy" ? (
                          <button type="button" className="btn btn-secondary" onClick={() => copyShare()}>{copied ? t.shareCopied : t.shareCopy}</button>
                        ) : (
                          <a className="btn btn-primary" href={buildShareIntent(shareOpen, shareLine)} target="_blank" rel="noopener noreferrer">{shareLabels[shareOpen]}</a>
                        )}
                        <button type="button" className="link-quiet" onClick={() => copyShare()}>{copied ? t.shareCopied : t.shareCopy}</button>
                        {shareCard ? <a className="link-quiet" href={shareCard.url} download={shareCard.name}>{t.shareDownload}</a> : null}
                        <button type="button" className="link-quiet" onClick={() => setShareOpen(null)}>{t.limitDismiss}</button>
                      </div>
                    </div>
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
        <button
          type="button"
          className="link-quiet"
          data-shipsite-example
          aria-pressed={busyExample || undefined}
          onClick={() => (busyExample ? stopSources() : void startExample(false))}
        >
          {busyExample ? t.stopExample : t.tryExample}
        </button>
        {sourceMode === "example" && phase === "listening" ? (
          <p className="tool-hint example-note" data-shipsite-example-credit>
            {autoExample ? `${t.exampleFallback} ${t.exampleCredit}` : t.exampleCredit}
          </p>
        ) : null}
        {phase !== "error" ? <p className="tool-hint privacy-note">{t.privacyNote}</p> : null}
      </div>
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
