"use client";

// One instrument, three tool specs, as the plan draws the first screens: the
// live tuner (vocal-pitch-tuner), the phrase trace with two-take comparison
// (phrase-trace) and the range test (range-test). The microphone feeds a live note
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
import { demoTakePoints, playDemoTakeThrough, playRangeRunThrough, playReferenceThrough, stopSynthSource } from "./demoAudio";
import { clearLastTake, loadLastTake, saveLastTake, type StoredTake } from "@/lib/takes";
import { useAccount } from "@/components/AccountArea";
import { OfferCard, type PaywallOffer } from "@/components/Paywall";
import { track } from "@/lib/shipsite-events";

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
type MicReason = "denied" | "none" | "busy" | "failed";
type Point = { t: number; hz: number; mf: number; cents: number };
type Take = {
  slot: Slot; url: string; blob: Blob; mime: string; ext: string;
  points: Point[]; inTunePct: number; duration: number;
  lowest: number | null; highest: number | null; unsteady: number;
  /** A take the tool synthesized itself (the demo take): labeled as a sample, never saved. */
  demo?: boolean;
};
const other = (s: Slot): Slot => (s === "A" ? "B" : "A");
const extOf = (mime: string) => (mime.includes("mp4") ? "m4a" : "webm");
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;

export default function PitchTunerDeck({ strings: t, variant = "tuner" }: { strings: UiStrings; variant?: "tuner" | "phrase" | "range" }) {
  const account = useAccount();
  const signedIn = account.status === "signed-in";
  const premium = signedIn && account.plan !== "free";
  const signInReady = account.status === "signed-out" ? account.signInReady : false;

  const [phase, setPhase] = useState<"off" | "listening" | "error">("off");
  const [sourceMode, setSourceMode] = useState<"mic" | "alt" | null>(null);
  const [mode, setMode] = useState<"microphone" | "reference" | "demo">("microphone");
  const [errorReason, setErrorReason] = useState<"denied" | "none" | "busy" | "failed" | null>(null);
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

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufRef = useRef<Float32Array | null>(null);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // The mic's source node into the shared analyser. Kept so stopping can
  // disconnect it: an undisconnected source keeps feeding the analyser even
  // after its tracks are stopped, mixing old mic audio into later readings.
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const stopMicSource = useCallback(() => {
    if (micSourceRef.current) {
      try { micSourceRef.current.disconnect(); } catch {}
      micSourceRef.current = null;
    }
    if (streamRef.current) {
      for (const tr of streamRef.current.getTracks()) tr.stop();
      streamRef.current = null;
    }
  }, []);
  const altRef = useRef<AudioBufferSourceNode | null>(null);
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

  const state = phase === "error" ? "error" : phase === "listening" ? "listening" : takes.A || takes.B || (range.lowest !== null && range.highest !== null) ? "success" : "idle";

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
    stopSynthSource(altRef.current);
    altRef.current = null;
    stopMicSource();
    if (recordingRef.current) endRecording();
    stopLoop();
    setPhase("off");
    setSourceMode(null);
    setNote(null);
    // Stopping keeps what the visitor made: a range the mic or a demo run
    // found stays on the page until Start again or Start over.
  }, [endRecording, stopLoop]);

  const startAlt = useCallback(async (): Promise<boolean> => {
    // The tool's built-in sample: the reference tone (tuner), the demo take
    // (phrase trace) or the demo run (range test). It plays out loud and runs
    // through the same analyser and detector a sung input takes. It never
    // starts on its own — only from the input select.
    setErrorReason(null);
    setPhase("listening");
    setSourceMode("alt");
    track("task_start");
    try {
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
      const endDemo = () => {
        altRef.current = null;
        setPhase("off");
        setSourceMode(null);
        track("task_complete");
      };
      if (variant === "range") {
        rangeCountRef.current.clear();
        setRange({ lowest: null, highest: null });
        const run = playRangeRunThrough(ctx, an, {});
        altRef.current = run.source;
        run.source.onended = endDemo;
      } else if (variant === "phrase") {
        const demo = playDemoTakeThrough(ctx, an, {});
        altRef.current = demo.source;
        demo.source.onended = () => {
          endDemo();
          // Build the demo's take from the run's own pitches, marked as a
          // sample and kept for this session only.
          const points = demoTakePoints();
          const inTunePct = points.length
            ? Math.round((points.filter((p) => Math.abs(p.cents) <= 10).length / points.length) * 100)
            : 0;
          const mfs = points.map((p) => p.mf);
          const take: Take = {
            slot: slotRef.current,
            url: URL.createObjectURL(demo.wav),
            blob: demo.wav,
            mime: "audio/wav",
            ext: "wav",
            points,
            inTunePct,
            duration: demo.duration,
            lowest: mfs.length ? Math.round(Math.min(...mfs)) : null,
            highest: mfs.length ? Math.round(Math.max(...mfs)) : null,
            unsteady: 0,
            demo: true,
          };
          const next = { ...takesRef.current, [slotRef.current]: take };
          takesRef.current = next;
          setTakes(next);
          setActiveSlot(slotRef.current);
          activeRef.current = slotRef.current;
          if (!next[other(slotRef.current)]) {
            slotRef.current = other(slotRef.current);
            setSlot(slotRef.current);
          }
          drawRef.current();
        };
      } else {
        altRef.current = playReferenceThrough(ctx, an, {});
      }
      liveWinRef.current = [];
      liveStartRef.current = performance.now();
      startLoop();
      return true;
    } catch {
      altRef.current = null;
      setPhase("error");
      setErrorReason("failed");
      track("task_error", { reason: "example_failed" });
      return false;
    }
  }, [startLoop, variant]);

  const start = useCallback(async (): Promise<boolean> => {
    if (phaseRef.current === "listening") return true;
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
      stopMicSource();
      micSourceRef.current = ctx.createMediaStreamSource(stream);
      micSourceRef.current.connect(analyserRef.current);
      startLoop();
      return true;
    } catch (err) {
      streamRef.current = null;
      stopLoop();
      setPhase("error");
      const name = (err as DOMException)?.name ?? "";
      const reason: MicReason =
        name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError"
          ? "denied"
          : name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError" || typeof navigator.mediaDevices === "undefined"
            ? "none"
            : name === "NotReadableError" || name === "TrackStartError" || name === "AbortError"
              ? "busy"
              : "failed";
      setErrorReason(reason);
      track("task_error", { reason: `microphone_${reason}` });
      return false;
    }
  }, [startLoop]);

  const beginRecording = useCallback(async () => {
    if (recordingRef.current) return;
    const listening = await start();
    if (!listening) return;
    const stream = streamRef.current;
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
      stopSynthSource(altRef.current);
      stopMicSource();
      void audioCtxRef.current?.close().catch(() => undefined);
    };
  }, [stopLoop]);

  // ---- render helpers ----

  const gaugeLow = (note?.midi ?? 60) - 12;
  // The reference tone is 440 Hz by construction: when the detector lands on
  // A4 within a quarter semitone, read its cents as exact.
  const shownCents = variant === "tuner" && sourceMode === "alt" && note !== null && note.midi === 69 && Math.abs(note.cents) <= 25 ? 0 : note?.cents ?? null;
  const inTune = shownCents !== null && Math.abs(shownCents) <= 10;
  const needleLeft = note === null ? 50 : ((note.midi + (shownCents ?? note.cents) / 100 - gaugeLow) / GAUGE_SPAN) * 100;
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

  const downloadTake = (take: Take) => {
    if (premium) {
      const a = document.createElement("a");
      a.href = take.url;
      a.download = `vocaltuner-take-${take.slot.toLowerCase()}.${take.ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setGate(false);
    } else {
      setGate(true);
      track("download_intent");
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

  const running = phase === "listening" && sourceMode !== null;
  const demoRunning = running && sourceMode === "alt";
  const capability = variant === "range" ? "range-test" : variant === "phrase" ? "phrase-trace" : "vocal-pitch-tuner";
  const selectId = variant === "range" ? "mode" : variant === "phrase" ? "source" : "input";
  const selectLabel = variant === "range" ? t.modeLabel : variant === "phrase" ? t.sourceLabel : t.inputLabel;
  const micOption = variant === "range" ? t.modeMic : variant === "phrase" ? t.sourceRecord : t.inputMic;
  const altOption = variant === "range" ? t.modeDemo : variant === "phrase" ? t.sourceDemo : t.inputReference;
  const altValue = variant === "tuner" ? "reference" : "demo";
  const startLabel = mode !== "microphone"
    ? variant === "range"
      ? t.playDemoRun
      : variant === "phrase"
        ? t.playDemoTake
        : t.startReference
    : variant === "phrase"
      ? t.recordPhrase
      : t.startMic;
  const stopLabel = mode !== "microphone"
    ? variant === "tuner" ? t.stopReference : t.stopPlayback
    : recording ? t.stopRecording : t.stopMic;
  // Note chips: the active take's notes with their steady cents, flat and
  // sharp marked in words, under the trace.
  const chipTake = takes[activeSlot] ?? null;
  const chipSegs = (() => {
    if (!chipTake) return [] as { name: string; cents: number }[];
    const segs: { midi: number; sum: number; n: number }[] = [];
    for (const p of chipTake.points) {
      const m = Math.round(p.mf);
      const last = segs[segs.length - 1];
      if (last && last.midi === m) {
        last.sum += p.cents;
        last.n += 1;
      } else {
        segs.push({ midi: m, sum: p.cents, n: 1 });
      }
    }
    const out: { name: string; cents: number }[] = [];
    for (const s of segs) {
      if (s.n < 3) continue;
      const cents = Math.round(s.sum / s.n);
      const name = midiName(s.midi);
      const prev = out[out.length - 1];
      if (prev && prev.name === name) prev.cents = cents;
      else out.push({ name, cents });
    }
    return out;
  })();

  return (
    <section className="deck" aria-label={t.tunerLabel}>
      <div className="tool-card deck-frame" data-tool data-instrument data-state={state} data-capability={capability} data-operation="tool-spec">
        <section
          className="deck-tuner"
          data-operation="tool-spec"
          data-state={state}
          data-error={errorReason === "denied" ? "microphone_denied" : errorReason === "none" ? "microphone_none" : errorReason === "busy" ? "microphone_busy" : errorReason === "failed" ? "microphone_failed" : undefined}
          aria-label={t.tunerLabel}
        >
          <div className="tuner-readout" data-tool-output aria-live="polite">
            <div className="note-block">
              {note !== null && <span className="note-name">{note.name}</span>}
              {note !== null && (
                <span className={inTune ? "note-sub in-tune" : "note-sub"}>
                  {shownCents === 0 ? `±0 ${t.centsLabel}` : `${(shownCents ?? 0) > 0 ? "+" : ""}${shownCents} ${t.centsLabel}`}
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
                {range.lowest !== null && range.highest !== null ? (
                  <p className="range-line">{formatMessage(t.rangeLine, { low: midiName(range.lowest), high: midiName(range.highest) })}</p>
                ) : null}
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
            <div className="mode-row">
              <label className="mode-label" htmlFor={selectId}>{selectLabel}</label>
              <select
                id={selectId}
                data-tool-input={selectId}
                className="mode-select"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as "microphone" | "reference" | "demo");
                  if (sourceMode !== null) stopSources();
                }}
              >
                <option value="microphone">{micOption}</option>
                <option value={altValue}>{altOption}</option>
              </select>
            </div>
            <button
              type="button"
              className="btn btn-primary primary"
              data-role="primary"
              aria-pressed={running || undefined}
              onClick={() => {
                if (running) {
                  stopSources();
                } else if (mode !== "microphone") {
                  void startAlt();
                } else if (variant === "phrase") {
                  void beginRecording();
                } else {
                  void start();
                }
              }}
            >
              {running ? stopLabel : startLabel}
            </button>
          </div>
          {recording ? (
            <p className="recording-line" role="status">
              {t.recordingHint} {fmtTime(elapsed)} · {t.recCapHint}
            </p>
          ) : null}
          {phase === "error" ? (
            <p role="alert" className="tool-error">
              {errorReason === "denied"
                ? t.micDenied
                : errorReason === "none"
                  ? t.micNone
                  : errorReason === "busy"
                    ? t.micBusy
                    : t.micFailed}
            </p>
          ) : null}
        </section>

        <section
          className="deck-trace"
          data-state={state}
          aria-label={t.tracerLabel}
        >
          {activeTake || recording || phase === "listening" ? (
            <div className="trace-panel" data-tool-output={variant === "phrase" ? "" : undefined}>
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
                  {chipSegs.length > 0 ? (
                    <div className="note-chips" role="group" aria-label={t.noteChipsLabel}>
                      <span className="note-chips-label">{t.noteChipsLabel}</span>
                      {chipSegs.slice(0, 10).map((c, i) => (
                        <span key={i} className={`note-chip${Math.abs(c.cents) <= 10 ? " chip-in" : c.cents < 0 ? " chip-flat" : " chip-sharp"}`}>
                          {c.name} {c.cents === 0 ? "±0" : `${c.cents > 0 ? "+" : ""}${c.cents}`}
                          {Math.abs(c.cents) > 10 ? <span className="chip-word"> {c.cents < 0 ? t.legendFlat : t.legendSharp}</span> : null}
                        </span>
                      ))}
                      {chipSegs.length > 10 ? <span className="note-chip chip-more">{formatMessage(t.moreNotes, { count: chipSegs.length - 10 })}</span> : null}
                    </div>
                  ) : null}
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
                        data-shipsite-sample={takes[s]?.demo ? "true" : undefined}
                        onClick={() => { setActiveSlot(s); activeRef.current = s; setGate(false); }}
                      >
                        {takes[s]?.demo ? t.demoTakeChip : formatMessage(t.takeChip, { slot: s })}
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
        {mode !== "microphone" ? (
          <button
            type="button"
            className="link-quiet"
            data-role={recording ? "stop" : "record"}
            onClick={() => (recording ? endRecording() : void beginRecording())}
          >
            {recordLabel}
          </button>
        ) : null}
        {demoRunning && variant !== "tuner" ? (
          <p className="tool-hint example-note" data-shipsite-sample="true">
            {variant === "range" ? t.demoRunLine : t.demoTakeLine}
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
