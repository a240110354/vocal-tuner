"use client";

// The vocal range test: the same on-device pitch engine as the tuner, watching
// for the lowest and highest notes the singer can hold. Nothing is uploaded.
// When no microphone can be opened, the same engine listens to an example
// recording instead, and says so beside the readout.

import { useCallback, useEffect, useRef, useState } from "react";
import { detectPitch, toNote, type NoteReading } from "@/lib/pitch";
import { uiStringsFor } from "@/lib/ui-strings";
import { playExampleThrough, stopExampleSource } from "./exampleAudio";

type Props = { language: string };

// A reading counts as sustained once the voice has sat on the same note
// (within 60 cents) for this long.
const SUSTAIN_MS = 700;

type Held = { name: string; midi: number };

export default function RangeTest({ language }: Props) {
  const t = uiStringsFor(language);
  const [status, setStatus] = useState<"idle" | "working" | "listening">("idle");
  const [deviceId, setDeviceId] = useState("default");
  const [micName, setMicName] = useState<string | null>(null);
  const [heldLow, setHeldLow] = useState<Held | null>(null);
  const [heldHigh, setHeldHigh] = useState<Held | null>(null);
  const [live, setLive] = useState<NoteReading | null>(null);
  const [errorReason, setErrorReason] = useState<"denied" | "failed" | null>(null);
  const [exampleMode, setExampleMode] = useState(false);
  const [autoExample, setAutoExample] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const exampleRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdRef = useRef<{ midi: number; since: number } | null>(null);

  const stop = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    stopExampleSource(exampleRef.current);
    exampleRef.current = null;
    setExampleMode(false);
    setAutoExample(false);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    holdRef.current = null;
    setLive(null);
    setStatus("idle");
  }, []);

  useEffect(() => stop, [stop]);

  const record = useCallback((reading: NoteReading) => {
    setHeldLow((low) => (low === null || reading.midi < low.midi ? { name: reading.name, midi: reading.midi } : low));
    setHeldHigh((high) => (high === null || reading.midi > high.midi ? { name: reading.name, midi: reading.midi } : high));
  }, []);

  const listen = useCallback(
    (analyser: AnalyserNode, sampleRate: number) => {
      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        const freqHz = detectPitch(buf, sampleRate);
        const reading = freqHz === null ? null : toNote(freqHz);
        if (reading) {
          setLive(reading);
          const now = performance.now();
          const hold = holdRef.current;
          if (hold && hold.midi === reading.midi && now - hold.since >= SUSTAIN_MS) {
            record(reading);
            holdRef.current = { midi: reading.midi, since: now - SUSTAIN_MS };
          } else if (!hold || hold.midi !== reading.midi) {
            holdRef.current = { midi: reading.midi, since: now };
          }
        } else {
          setLive(null);
          holdRef.current = null;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [record],
  );

  const startMic = useCallback(async () => {
    setErrorReason(null);
    setStatus("working");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(deviceId !== "default" ? { deviceId: { exact: deviceId } } : {}) },
      });
      streamRef.current = stream;
      setMicName(stream.getAudioTracks()[0]?.label ?? null);
      const ctx = new AudioContext();
      await ctx.resume();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      setStatus("listening");
      listen(analyser, ctx.sampleRate);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        // Denied is the visitor's choice: show the fix, not an example.
        setStatus("idle");
        setErrorReason("denied");
        return;
      }
      // No microphone could be opened: listen to the example recording
      // instead, and say so beside the readout.
      const ok = await startExample(true);
      if (!ok) {
        setStatus("idle");
        setErrorReason("failed");
      }
    }
  }, [deviceId, listen]);

  async function startExample(auto: boolean): Promise<boolean> {
    setErrorReason(null);
    setStatus("working");
    try {
      const ctx = new AudioContext();
      await ctx.resume();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const src = await playExampleThrough(ctx, analyser);
      exampleRef.current = src;
      setExampleMode(true);
      setAutoExample(auto);
      setStatus("listening");
      listen(analyser, ctx.sampleRate);
      return true;
    } catch {
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      setStatus("idle");
      return false;
    }
  }

  const reset = useCallback(() => {
    setHeldLow(null);
    setHeldHigh(null);
    setErrorReason(null);
  }, []);

  // The finished range as a small text file the visitor keeps (PRD: export
  // fires on a download of the range result; the file never touches a server).
  const [rangeHref, setRangeHref] = useState<string | null>(null);
  useEffect(() => {
    if (!heldLow || !heldHigh) return;
    const text = [
      "Vocal range test — Vocal Tuner",
      `${t.rangeLowest}: ${heldLow.name}`,
      `${t.rangeHighest}: ${heldHigh.name}`,
      `${heldHigh.midi - heldLow.midi} ${t.rangeNotes}`,
      `Measured ${new Date().toISOString()}`,
    ].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    setRangeHref(url);
    return () => URL.revokeObjectURL(url);
  }, [heldLow, heldHigh, t]);


  const ready = status !== "idle";
  const hasRange = heldLow !== null && heldHigh !== null;
  const semitones = hasRange ? (heldHigh as Held).midi - (heldLow as Held).midi : 0;

  return (
    <section
      className="tool-card"
      data-capability="vocal-range-test"
      data-operation="tool-spec"
      data-state={errorReason ? "error" : hasRange ? "success" : ready ? "working" : "idle"}
      aria-label={t.rangeLabel}
    >
      <form noValidate onSubmit={(e) => e.preventDefault()}>
        <div className="field-row">
          <label htmlFor="range-mic">
            <span className="field-label">{t.micLabel}</span>
            <select
              id="range-mic"
              data-tool-input="mic"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
            >
              <option value="default">{micName ?? t.micDefault}</option>
            </select>
          </label>
        </div>

        <div className="tuner-readout" data-tool-output="range">
          {hasRange ? (
            <>
              <p className="range-pair">
                <span className="range-note">{heldLow?.name}</span>
                <span className="range-dash" aria-hidden="true">to</span>
                <span className="range-note">{heldHigh?.name}</span>
              </p>
              <p className="range-detail">
                {t.rangeLowest} {heldLow?.name} · {t.rangeHighest} {heldHigh?.name} · {semitones} {t.rangeNotes}
              </p>
            </>
          ) : status === "listening" || heldLow || heldHigh ? (
            <p className="tool-hint">{t.rangeNone}</p>
          ) : (
            <p className="tool-hint">{t.rangeIdleHint}</p>
          )}
        </div>

        {status === "listening" && live ? (
          <p className="live-now">
            {live.name} <span className="live-cents">{live.cents > 0 ? "+" : ""}{live.cents}</span>
          </p>
        ) : null}

        <div className="tuner-actions">
          {ready ? (
            <button type="button" className="btn btn-primary" onClick={stop}>
              {t.stopMic}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={startMic}>
              {t.startMic}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            data-shipsite-example
            aria-pressed={status === "listening" && exampleMode ? true : undefined}
            onClick={() => (status === "listening" && exampleMode ? stop() : startExample(false))}
          >
            {status === "listening" && exampleMode ? t.stopExample : t.tryExample}
          </button>
          {hasRange ? (
            <button type="button" className="btn btn-secondary" onClick={reset}>
              {t.rangeReset}
            </button>
          ) : null}
          {rangeHref ? (
            <a
              className="btn btn-secondary"
              href={rangeHref}
              download="vocal-range.txt"
              data-shipsite-export="range_result"
            >
              {t.rangeDownload}
            </a>
          ) : null}
        </div>

        {exampleMode && status === "listening" ? (
          <p className="tool-hint example-note" data-shipsite-example-credit>
            {autoExample ? `${t.exampleFallback} ${t.exampleCredit}` : t.exampleCredit}
          </p>
        ) : null}

        {errorReason ? (
          <p role="alert" className="tool-error" data-task-reason={errorReason === "denied" ? "microphone_denied" : "microphone_failed"}>
            {errorReason === "denied" ? t.micDenied : t.micFailed}
          </p>
        ) : null}
      </form>
    </section>
  );
}
