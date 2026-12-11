"use client";

// The live tuner: microphone in, note name and cents deviation out, in real
// time, entirely on the device. No audio leaves the page. When no microphone
// can be opened, the same engine runs on an example recording instead, and
// says so beside the readout.

import { useCallback, useEffect, useRef, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";
import { centsToUnit, detectPitch, toNote } from "@/lib/pitch";
import { playExampleThrough, stopExampleSource } from "./exampleAudio";
import { track } from "@/lib/site-events";

type Status = "idle" | "starting" | "live" | "error";

const WINDOW = 2048;

export default function LiveTuner({ strings: t }: { strings: UiStrings }) {
  const [status, setStatus] = useState<Status>("idle");
  const [mic, setMic] = useState("default");
  const [note, setNote] = useState<string | null>(null);
  const [cents, setCents] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [exampleMode, setExampleMode] = useState(false);
  const [autoExample, setAutoExample] = useState(false);
  const [errorReason, setErrorReason] = useState<"denied" | "failed" | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const exampleRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number>(0);
  const bufRef = useRef(new Float32Array(WINDOW));
  const smoothRef = useRef<{ freq: number; until: number }>({ freq: 0, until: 0 });

  const stopExampleSourceOnly = useCallback(() => {
    stopExampleSource(exampleRef.current);
    exampleRef.current = null;
    setExampleMode(false);
    setAutoExample(false);
  }, []);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    stopExampleSourceOnly();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    analyserRef.current = null;
    setStatus("idle");
    setNote(null);
    setCents(null);
    setLevel(0);
  }, [stopExampleSourceOnly]);

  useEffect(() => stop, [stop]);

  const loop = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const buf = bufRef.current;
    analyser.getFloatTimeDomainData(buf);
    // Mic level for the indicator.
    let peak = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const v = Math.abs(buf[i]);
      if (v > peak) peak = v;
    }
    setLevel(Math.min(1, peak * 2.2));

    const freq = detectPitch(buf, analyser.context.sampleRate);
    const now = performance.now();
    if (freq) {
      // Hold a reading briefly so the needle does not flicker between syllables.
      smoothRef.current = { freq, until: now + 260 };
    }
    const held = smoothRef.current;
    if (held.freq && now < held.until) {
      const reading = toNote(held.freq);
      setNote(reading.name);
      setCents(reading.cents);
    } else if (!freq) {
      setNote(null);
      setCents(null);
    }
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const startExample = useCallback(async (auto: boolean): Promise<boolean> => {
    track("task_start");
    setStatus("starting");
    setErrorReason(null);
    try {
      const ctx = new AudioContext();
      await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = WINDOW * 2;
      const src = await playExampleThrough(ctx, analyser);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      exampleRef.current = src;
      setExampleMode(true);
      setAutoExample(auto);
      setStatus("live");
      track("task_complete", { source: "example" });
      smoothRef.current = { freq: 0, until: 0 };
      rafRef.current = requestAnimationFrame(loop);
      return true;
    } catch {
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      analyserRef.current = null;
      return false;
    }
  }, [loop]);

  const start = useCallback(async () => {
    track("task_start");
    setStatus("starting");
    setErrorReason(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const ctx = new AudioContext();
      await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = WINDOW * 2;
      source.connect(analyser);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      setStatus("live");
      track("task_complete", { source: "microphone" });
      smoothRef.current = { freq: 0, until: 0 };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        // No usable microphone (denied or blocked): fall back to the example,
        // and say so beside the readout instead of showing an error.
        const ok = await startExample(true);
        if (!ok) {
          track("task_error", { reason: "microphone_denied" });
          setErrorReason("denied");
          setStatus("error");
        }
        return;
      }
      // No microphone could be opened: run the same engine on the example
      // recording instead, and say so beside the readout.
      const ok = await startExample(true);
      if (!ok) {
        track("task_error", { reason: "microphone_failed" });
        setErrorReason("failed");
        setStatus("error");
      }
    }
  }, [loop, startExample]);

  const busy = status === "starting";
  const dataState = status === "live" ? "success" : status === "error" ? "error" : busy ? "working" : "idle";

  return (
    <section
      data-capability="live-tuner"
      data-operation="tool-spec"
      data-state={dataState}
      aria-label={t.tunerLabel}
      className="tool-card"
    >
      <form noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="field-row">
          <label htmlFor="mic">{t.micLabel}</label>
          <select
            id="mic"
            data-tool-input="mic"
            value={mic}
            onChange={(event) => setMic(event.target.value)}
          >
            <option value="default">{t.micDefault}</option>
          </select>
        </div>

        <div className="tuner-readout" data-tool-output aria-live="polite">
          <div className="note-block">
            <span className="note-name">{note ?? "—"}</span>
            <span className="note-sub">{cents === null ? t.listeningHint : `${cents > 0 ? "+" : ""}${cents} ${t.centsLabel}`}</span>
          </div>
          <div className="cents-strip" role="img" aria-label={`${t.centsLabel}: ${cents ?? 0}`}>
            <span className="cents-mark" style={{ left: `${centsToUnit(cents ?? -50) * 100}%` }} />
          </div>
          <div className="level-row">
            <span className="level-label">{t.levelLabel}</span>
            <div className="level-track">
              <div className="level-fill" style={{ width: `${Math.round(level * 100)}%` }} />
            </div>
          </div>
        </div>

        <div className="capability-actions">
          <button
            type="button"
            className="btn btn-primary primary"
            aria-busy={busy || undefined}
            onClick={() => (status === "live" ? stop() : start())}
          >
            {status === "live" ? t.stopMic : busy ? t.startingMic : t.startMic}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            data-shipsite-example
            aria-pressed={status === "live" && exampleMode ? true : undefined}
            onClick={() => (status === "live" && exampleMode ? stop() : startExample(false))}
          >
            {status === "live" && exampleMode ? t.stopExample : t.tryExample}
          </button>
        </div>

        {exampleMode && status === "live" ? (
          <p className="tool-hint example-note" data-shipsite-example-credit>
            {autoExample ? `${t.exampleFallback} ${t.exampleCredit}` : t.exampleCredit}
          </p>
        ) : null}

        {status === "error" ? (
          <p role="alert" className="tool-error" data-task-reason={errorReason === "denied" ? "microphone_denied" : "microphone_failed"}>
            {errorReason === "denied" ? t.micDenied : t.micFailed}
          </p>
        ) : null}
      </form>
    </section>
  );
}
