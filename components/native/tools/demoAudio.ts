// Local synthesis for the tools' non-microphone inputs: the A4 reference
// tone, the phrase tracer's demo take and the range test's demo run. Every
// one is built here in the browser and fed through the same analyser the
// microphone uses, so the detector, the trace and the range scorer run the
// identical path a sung input takes. Nothing is uploaded, no example file
// is fetched, and the pitches are exact by construction.

const midiHz = (midi: number, cents = 0): number => 440 * Math.pow(2, (midi + cents / 100 - 69) / 12);

/** One buffer of sine notes with short gaps. A short fade at each note's
 * edges keeps the detector from reading the click as pitch. */
function synthBuffer(
  ctx: AudioContext,
  notes: { midi: number; cents?: number; hold: number }[],
  gap = 0.15,
  amp = 0.45,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const total = notes.reduce((sum, n) => sum + n.hold + gap, 0) * sr;
  const buf = ctx.createBuffer(1, Math.ceil(total), sr);
  const d = buf.getChannelData(0);
  let at = 0;
  for (const n of notes) {
    const hz = midiHz(n.midi, n.cents ?? 0);
    const hold = Math.floor(n.hold * sr);
    const ramp = Math.min(Math.floor(0.01 * sr), hold >> 2);
    for (let i = 0; i < hold; i++) {
      const env = i < ramp ? i / ramp : i >= hold - ramp ? (hold - i) / ramp : 1;
      d[at + i] += Math.sin(2 * Math.PI * hz * (i / sr)) * amp * env;
    }
    at += hold + Math.floor(gap * sr);
  }
  return buf;
}

/** Play a buffer through `analyser` and (unless told otherwise) out loud. */
function playBuffer(
  ctx: AudioContext,
  analyser: AnalyserNode,
  buffer: AudioBuffer,
  opts?: { loop?: boolean; audible?: boolean; gain?: number },
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = opts?.loop ?? false;
  src.connect(analyser);
  if (opts?.audible !== false) {
    const g = ctx.createGain();
    g.gain.value = opts?.gain ?? 0.8;
    src.connect(g);
    g.connect(ctx.destination);
  }
  src.start();
  return src;
}

/** The reference tone: a clean 440 Hz A4, looped until the visitor stops it. */
export function playReferenceThrough(
  ctx: AudioContext,
  analyser: AnalyserNode,
  opts?: { audible?: boolean },
): AudioBufferSourceNode {
  return playBuffer(ctx, analyser, synthBuffer(ctx, [{ midi: 69, hold: 2 }]), {
    loop: true,
    audible: opts?.audible,
    gain: 0.5,
  });
}

export type DemoRun = { source: AudioBufferSourceNode; duration: number };

/** The phrase tracer's demo take: four held notes, two deliberately off
 * (E4 −28¢ flat, G4 +41¢ sharp). Returns its WAV for playback and download. */
export function playDemoTakeThrough(
  ctx: AudioContext,
  analyser: AnalyserNode,
  opts?: { audible?: boolean },
): DemoRun & { wav: Blob } {
  const buffer = synthBuffer(ctx, [
    { midi: 60, cents: 5, hold: 0.9 }, // C4 +5¢
    { midi: 64, cents: -28, hold: 0.9 }, // E4 −28¢ — flat
    { midi: 67, cents: 41, hold: 0.9 }, // G4 +41¢ — sharp
    { midi: 72, cents: -12, hold: 1.0 }, // C5 −12¢
  ]);
  return {
    source: playBuffer(ctx, analyser, buffer, { audible: opts?.audible, gain: 0.85 }),
    duration: buffer.duration,
    wav: encodeWav(buffer),
  };
}

/** The range test's demo run: a stepwise descent to G3, then an ascent to
 * E5, long enough on each note for the sustained-note scorer to count it. */
export function playRangeRunThrough(
  ctx: AudioContext,
  analyser: AnalyserNode,
  opts?: { audible?: boolean },
): DemoRun {
  const notes: { midi: number; hold: number }[] = [];
  for (let m = 60; m >= 55; m--) notes.push({ midi: m, hold: 0.55 }); // C4 down to G3
  notes.push({ midi: 55, hold: 0.2 });
  for (const m of [60, 64, 67, 72, 76]) notes.push({ midi: m, hold: 0.55 }); // up to E5
  const buffer = synthBuffer(ctx, notes, 0.08);
  return {
    source: playBuffer(ctx, analyser, buffer, { audible: opts?.audible, gain: 0.7 }),
    duration: buffer.duration,
  };
}

/** A take's audio as a 16-bit PCM WAV blob, so a demo take plays and
 * downloads exactly like a recorded one. */
export function encodeWav(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytes = 44 + frames * channels * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const write = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, frames * channels * 2, true);
  let at = 44;
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(at, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      at += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

export type DemoPoint = { t: number; hz: number; mf: number; cents: number };

const DEMO_TAKE_NOTES: { midi: number; cents: number; hold: number }[] = [
  { midi: 60, cents: 5, hold: 0.9 }, // C4 +5¢
  { midi: 64, cents: -28, hold: 0.9 }, // E4 −28¢ — flat
  { midi: 67, cents: 41, hold: 0.9 }, // G4 +41¢ — sharp
  { midi: 72, cents: -12, hold: 1.0 }, // C5 −12¢
];

/** The demo take as pitch points, exactly the notes the synth plays and
 * with its exact timing (0.15 s gaps), sampled every ~60 ms inside each
 * hold — so the drawn trace matches the audible take frame for frame. */
export function demoTakePoints(stepMs = 60): DemoPoint[] {
  const pts: DemoPoint[] = [];
  let at = 0;
  for (const n of DEMO_TAKE_NOTES) {
    const hz = midiHz(n.midi, n.cents);
    const steps = Math.max(2, Math.floor((n.hold * 1000) / stepMs));
    for (let i = 0; i <= steps; i++) {
      pts.push({ t: at + (i / steps) * n.hold, hz, mf: n.midi + n.cents / 100, cents: n.cents });
    }
    at += n.hold + 0.15;
  }
  return pts;
}

/** Stop a synthesised source and leave nothing ringing. */
export function stopSynthSource(source: AudioBufferSourceNode | null): void {
  if (!source) return;
  try {
    source.stop();
  } catch {
    // already ended
  }
  source.disconnect();
}
