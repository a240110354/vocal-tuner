"use client";

// The phrase tracer: records a sung phrase from the microphone already
// started by the tuner (or started here), then draws its pitch trace and
// marks each note that was flat or sharp. No audio leaves the device.

import { useCallback, useEffect, useRef, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";
import { detectPitch, toNote } from "@/lib/pitch";

type Status = "idle" | "starting" | "ready" | "recording" | "done" | "error";
type Sample = { t: number; cents: number | null };

const WINDOW = 2048;
const WIDTH = 600;
const HEIGHT = 140;

export default function PhraseTracer({ strings: t }: { strings: UiStrings }) {
  const [status, setStatus] = useState<Status>("idle");
  const [phrase, setPhrase] = useState("");
  const [errorReason, setErrorReason] = useState<"no-mic" | "mic" | null>(null);
  const [trace, setTrace] = useState<Sample[] | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const bufRef = useRef(new Float32Array(WINDOW));
  const samplesRef = useRef<Sample[]>([]);
  const startedAtRef = useRef(0);

  const teardown = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    analyserRef.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const poll = useCallback(() => {
    const analyser = analyserRef.current;
    const ctx = ctxRef.current;
    if (!analyser || !ctx) return;
    analyser.getFloatTimeDomainData(bufRef.current);
    const freq = detectPitch(bufRef.current, ctx.sampleRate);
    const tMs = performance.now() - startedAtRef.current;
    samplesRef.current.push({ t: tMs, cents: freq ? toNote(freq).cents : null });
    rafRef.current = requestAnimationFrame(poll);
  }, []);

  const startMic = useCallback(async () => {
    setStatus("starting");
    setErrorReason(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const ctx = new AudioContext();
      await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = WINDOW * 2;
      ctx.createMediaStreamSource(stream).connect(analyser);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      setStatus("ready");
    } catch (err) {
      teardown();
      setStatus("error");
      const name = err instanceof DOMException ? err.name : "";
      setErrorReason(name === "NotAllowedError" || name === "SecurityError" ? "mic" : "mic");
    }
  }, [teardown]);

  const record = useCallback(() => {
    if (!analyserRef.current) {
      setStatus("error");
      setErrorReason("no-mic");
      return;
    }
    samplesRef.current = [];
    startedAtRef.current = performance.now();
    setStatus("recording");
    rafRef.current = requestAnimationFrame(poll);
  }, [poll]);

  const stopRecording = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    const samples = samplesRef.current.filter((s) => s.cents !== null);
    setTrace(samples.length >= 4 ? samples : samples);
    setStatus("done");
    teardown();
  }, [teardown]);

  const dataState =
    status === "recording" ? "working"
    : status === "done" && trace ? "success"
    : status === "error" ? "error"
    : status === "ready" ? "working"
    : "idle";

  // Draw the trace: x = time across the phrase, y = cents deviation.
  const span = trace && trace.length > 1 ? trace[trace.length - 1].t || 1 : 1;
  const points = (trace ?? [])
    .filter((s) => s.cents !== null)
    .map((s) => `${((s.t / span) * WIDTH).toFixed(1)},${(HEIGHT / 2 - ((s.cents as number) / 50) * (HEIGHT / 2 - 6)).toFixed(1)}`)
    .join(" ");

  const flatCount = (trace ?? []).filter((s) => s.cents !== null && (s.cents as number) <= -15).length;
  const sharpCount = (trace ?? []).filter((s) => s.cents !== null && (s.cents as number) >= 15).length;

  return (
    <section
      data-capability="phrase-tracer"
      data-operation="tool-spec"
      data-state={dataState}
      aria-label={t.tracerLabel}
      className="tool-card"
    >
      <form noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="field-row">
          <label htmlFor="phrase">{t.phraseLabel}</label>
          <input
            id="phrase"
            data-tool-input="phrase"
            type="text"
            value={phrase}
            placeholder={t.phrasePlaceholder}
            onChange={(event) => setPhrase(event.target.value)}
          />
        </div>

        {status === "recording" || trace ? (
          <div className="trace-strip" role="img" data-tool-output aria-label={t.traceTitle}>
            <span className="centre-line" aria-hidden="true" />
            {trace ? (
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="trace-svg" aria-hidden="true">
              {points ? <polyline points={points} fill="none" stroke="var(--flat)" strokeWidth="2.5" /> : null}
            </svg>
          ) : null}
          </div>
        ) : null}

        {status === "recording" ? (
          <p className="tool-hint" role="status">{t.recordingHint}</p>
        ) : null}

        <div className="capability-actions">
          <button
            type="button"
            className="btn btn-primary primary"
            aria-busy={status === "starting" || undefined}
            onClick={() => (analyserRef.current ? undefined : startMic())}
          >
            {t.startMic}
          </button>
          {status === "recording" ? (
            <button type="button" className="btn btn-secondary" onClick={stopRecording}>
              {t.stopRecording}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={record}>
              {t.recordPhrase}
            </button>
          )}
        </div>

        {status === "done" && trace ? (
          <div className="trace-summary">
            <p className="trace-count">
              {t.traceTitle}: {trace.length} samples · {t.traceFlat} {flatCount} · {t.traceSharp} {sharpCount}
            </p>
            {trace.length === 0 ? <p className="tool-hint">{t.traceEmpty}</p> : null}
            <p className="trace-legend">
              <span className="legend-label">{t.traceLegend}:</span>
              <span className="legend-item"><span className="dot dot-flat" aria-hidden="true" /> {t.traceFlat}</span>
              <span className="legend-item"><span className="dot dot-sharp" aria-hidden="true" /> {t.traceSharp}</span>
            </p>
          </div>
        ) : null}

        {status === "error" ? (
          <p role="alert" className="tool-error" data-task-reason={errorReason === "no-mic" ? "microphone_not_started" : "microphone_failed"}>
            {errorReason === "no-mic" ? t.needMicFirst : t.micFailed}
          </p>
        ) : null}
      </form>
    </section>
  );
}
