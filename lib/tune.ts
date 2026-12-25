"use client";

// The tuning engine: analysis, key-aware correction and WAV export. It runs
// entirely on the visitor's device: a file is decoded with the browser's own
// decoder, each frame's pitch comes from the site's own pitch detector, and
// the corrected audio is re-synthesised with a windowed overlap-add shifter.
// Nothing uploads: no AudioBuffer, Blob or Float32Array ever leaves the page.

import { detectPitch, toNote, midiName } from "@/lib/pitch";

export const SCALE_TONES: Record<"major" | "minor", number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

const KEY_PC: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6,
  Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

const AUDIO_EXT = /\.(wav|mp3|m4a|aac|ogg|oga|opus|flac|webm)$/i;
const FRAME = 2048;
const HOP = 512;

export type TuneSettings = {
  key: string;
  scale: "major" | "minor";
  strength: number; // 0..100
  speed: number; // 1..100 retune speed
};

export type TuneNote = {
  t: number; // seconds
  dur: number; // seconds
  midi: number;
  name: string;
  cents: number; // how far the note sang from its own name
  targetCents: number; // how far its target in the chosen scale sits
  hz: number;
};

export type TuneAnalysis = {
  duration: number;
  sampleRate: number;
  notes: TuneNote[];
  avgAbsCents: number;
  inTunePct: number;
  lowest: number | null;
  highest: number | null;
};

/** A file a visitor may hand the decoder: by MIME type or by extension. */
export function looksLikeAudio(file: { name: string; type: string }): boolean {
  return (file.type || "").startsWith("audio/") || AUDIO_EXT.test(file.name);
}

export async function decodeAudio(file: Blob): Promise<AudioBuffer> {
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const raw = await file.arrayBuffer();
    return await ctx.decodeAudioData(raw);
  } finally {
    void ctx.close();
  }
}

const yieldToUi = () => new Promise<void>((r) => window.setTimeout(r, 0));

/** Frames of pitch, then the sustained notes they group into. */
export async function analyzeBuffer(
  buffer: AudioBuffer,
  settings: TuneSettings,
  onProgress?: (p: number) => void,
): Promise<TuneAnalysis> {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const frames = Math.max(0, Math.floor((data.length - FRAME) / HOP));
  const perFrame: ({ midi: number; cents: number; mf: number } | null)[] = new Array(frames);
  for (let i = 0; i < frames; i++) {
    const off = i * HOP;
    const hz = detectPitch(data.subarray(off, off + FRAME) as Float32Array, sr);
    if (hz && hz > 60 && hz < 1400) {
      const n = toNote(hz);
      perFrame[i] = { midi: n.midi, cents: n.cents, mf: n.midi + n.cents / 100 };
    } else {
      perFrame[i] = null;
    }
    if (i % 500 === 499) {
      onProgress?.(0.1 + 0.4 * ((i + 1) / Math.max(1, frames)));
      await yieldToUi();
    }
  }

  const frameDur = HOP / sr;
  const notes: TuneNote[] = [];
  let runMidi: number | null = null;
  let runStart = 0;
  let runMfs: number[] = [];
  const flush = (endFrame: number) => {
    if (runMidi === null) return;
    const dur = (endFrame - runStart) * frameDur;
    if (dur >= 0.11 && runMfs.length >= 3) {
      const sorted = [...runMfs].sort((a, b) => a - b);
      const mf = sorted[Math.floor(sorted.length / 2)];
      const hz = 440 * Math.pow(2, (mf - 69) / 12);
      notes.push({
        t: runStart * frameDur,
        dur,
        midi: runMidi,
        name: midiName(runMidi),
        cents: Math.round((mf - runMidi) * 100),
        targetCents: 0,
        hz,
      });
    }
    runMidi = null;
    runMfs = [];
  };
  for (let i = 0; i < frames; i++) {
    const f = perFrame[i];
    const midi = f ? f.midi : null;
    if (runMidi !== null && (midi === null || midi !== runMidi)) flush(i);
    if (midi !== null) {
      if (runMidi === null) {
        runMidi = midi;
        runStart = i;
        runMfs = [];
      }
      runMfs.push(f!.mf);
    }
  }
  flush(frames);

  let absSum = 0;
  for (const note of notes) {
    note.targetCents = nearestScaleCents(note.midi + note.cents / 100, settings.key, settings.scale);
    absSum += Math.abs(note.targetCents);
  }
  const avgAbsCents = notes.length ? Math.round(absSum / notes.length) : 0;
  const inTune = notes.filter((n) => Math.abs(n.cents) <= 10).length;
  const midis = notes.map((n) => n.midi);
  return {
    duration: buffer.duration,
    sampleRate: sr,
    notes,
    avgAbsCents,
    inTunePct: notes.length ? Math.round((inTune / notes.length) * 100) : 0,
    lowest: midis.length ? Math.min(...midis) : null,
    highest: midis.length ? Math.max(...midis) : null,
  };
}

/** Cents from a sung microtone to the nearest note of the chosen scale. */
export function nearestScaleCents(mf: number, key: string, scale: "major" | "minor"): number {
  const root = KEY_PC[key] ?? 0;
  const tones = SCALE_TONES[scale] ?? SCALE_TONES.major;
  let best = 0;
  let bestDist = Infinity;
  for (let m = Math.floor(mf) - 2; m <= Math.ceil(mf) + 2; m++) {
    const pc = (((m - root) % 12) + 12) % 12;
    if (!tones.includes(pc)) continue;
    const dist = Math.abs(m - mf);
    if (dist < bestDist - 1e-9) {
      bestDist = dist;
      best = m;
    }
  }
  return Math.round((best - mf) * 100);
}

export type TuneResult = {
  channels: Float32Array[];
  sampleRate: number;
  notes: TuneNote[]; // the same notes with the shift that was applied
};

/** Correct the decoded audio toward the chosen key and scale. */
export async function tuneBuffer(
  buffer: AudioBuffer,
  settings: TuneSettings,
  analysis: TuneAnalysis,
  onProgress?: (p: number) => void,
): Promise<TuneResult> {
  const sr = buffer.sampleRate;
  const frameDur = HOP / sr;
  const frames = Math.max(0, Math.floor((buffer.length - FRAME) / HOP));
  // Which note each frame belongs to, and the cents shift to apply there.
  const frameShift = new Float32Array(Math.max(frames, 1));
  const attackFrames = Math.max(
    1,
    Math.round((sr * (0.42 * (1 - Math.min(100, Math.max(1, settings.speed)) / 100) + 0.02)) / HOP),
  );
  for (const note of analysis.notes) {
    const startF = Math.round(note.t / frameDur);
    const endF = Math.min(frames, startF + Math.round(note.dur / frameDur));
    const shift = note.targetCents * (Math.min(100, Math.max(0, settings.strength)) / 100);
    for (let i = startF; i < endF; i++) {
      const ramp = Math.min(1, (i - startF + 1) / attackFrames);
      frameShift[i] = shift * ramp;
    }
  }

  const w = new Float32Array(FRAME);
  for (let j = 0; j < FRAME; j++) w[j] = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (FRAME - 1));
  const out = buffer.numberOfChannels > 1 ? [new Float32Array(buffer.length), new Float32Array(buffer.length)] : [new Float32Array(buffer.length)];
  const norm = new Float32Array(buffer.length);
  const src0 = buffer.getChannelData(0);
  const src1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  for (let i = 0; i < frames; i++) {
    const off = i * HOP;
    const ratio = Math.pow(2, frameShift[i] / 1200);
    for (let j = 0; j < FRAME; j++) {
      const idx = off + j;
      const read = Math.min(buffer.length - 1, Math.max(0, off + Math.round(j * ratio)));
      const g = w[j];
      out[0][idx] += src0[read] * g;
      if (src1) out[1][idx] += src1[read] * g;
      norm[idx] += g;
    }
    if (i % 400 === 399) {
      onProgress?.(0.5 + 0.42 * ((i + 1) / frames));
      await yieldToUi();
    }
  }
  // Tail the frame windows could not reach.
  for (let k = frames * HOP; k < buffer.length; k++) {
    out[0][k] = src0[k];
    if (src1) out[1][k] = src1[k];
    norm[k] = Math.max(norm[k], 0.5);
  }
  let peak = 0;
  for (let k = 0; k < buffer.length; k++) {
    const g = Math.max(0.25, norm[k]);
    out[0][k] /= g;
    if (src1) out[1][k] /= g;
    const a = Math.max(Math.abs(out[0][k]), src1 ? Math.abs(out[1][k]) : 0);
    if (a > peak) peak = a;
  }
  if (peak > 0.98) {
    const g = 0.98 / peak;
    for (const ch of out) for (let k = 0; k < ch.length; k++) ch[k] *= g;
  }
  onProgress?.(0.98);
  const applied = analysis.notes.map((n) => ({
    ...n,
    cents: n.cents,
    targetCents: n.targetCents * (Math.min(100, Math.max(0, settings.strength)) / 100),
  }));
  return { channels: out, sampleRate: sr, notes: applied };
}

/** 16-bit PCM WAV, interleaved. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const nCh = channels.length;
  const framesN = channels[0].length;
  const bytes = 44 + framesN * nCh * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const ascii = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, nCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * nCh * 2, true);
  view.setUint16(32, nCh * 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, framesN * nCh * 2, true);
  let off = 44;
  for (let i = 0; i < framesN; i++) {
    for (let c = 0; c < nCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** 0:42 or 3:05, for a summary line. */
export function fmtSecs(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.floor(s) % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}
