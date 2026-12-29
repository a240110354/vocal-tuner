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
  // Estimate a note's center over roughly one vibrato cycle. Do not smooth
  // across quiet consonants/pauses or across large pitch jumps.
  const radius = Math.max(1, Math.round(0.09 / frameDur));
  const centerFrames = perFrame.map((frame, i) => {
    if (!frame) return null;
    let sum = frame.mf, count = 1;
    for (const direction of [-1, 1]) {
      for (let j = 1; j <= radius; j++) {
        const neighbor = perFrame[i + j * direction];
        if (!neighbor || Math.abs(neighbor.mf - frame.mf) > 1.2) break;
        sum += neighbor.mf;
        count++;
      }
    }
    return Math.round(sum / count);
  });
  // A brief crossing caused by vibrato is not a new note. Preserve actual
  // short notes and never bridge an unvoiced gap.
  for (let i = 0; i < frames;) {
    const current = centerFrames[i];
    let end = i + 1;
    while (end < frames && centerFrames[end] === current) end++;
    if (current !== null && end - i < Math.ceil(0.055 / frameDur)
        && i > 0 && end < frames && centerFrames[i-1] !== null
        && centerFrames[i-1] === centerFrames[end]) {
      centerFrames.fill(centerFrames[i-1], i, end);
    }
    i = end;
  }
  const frameCenter = FRAME / (2 * sr);
  const notes: TuneNote[] = [];
  let runMidi: number | null = null;
  let runStart = 0;
  let runMfs: number[] = [];
  const flush = (endFrame: number) => {
    if (runMidi === null) return;
    const dur = (endFrame - runStart) * frameDur;
    if (dur >= 0.085 && runMfs.length >= 3) {
      const sorted = [...runMfs].sort((a, b) => a - b);
      const mf = sorted[Math.floor(sorted.length / 2)];
      const hz = 440 * Math.pow(2, (mf - 69) / 12);
      notes.push({
        t: runStart * frameDur + frameCenter - frameDur / 2,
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
    const midi = centerFrames[i];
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

/** Read between samples without quantizing a pitch mark to a whole sample. */
function linearSample(data: Float32Array, position: number): number {
  const left = Math.floor(position);
  const f = position - left;
  return (data[left] ?? 0) * (1 - f) + (data[left + 1] ?? 0) * f;
}

/** Follow the same part of each cycle, even when the source has vibrato. */
function pitchMarks(source: Float32Array, start: number, end: number, period: number): number[] {
  const marks: number[] = [start];
  const radius = Math.max(2, Math.round(period * 0.24));
  const half = Math.max(4, Math.round(period * 0.4));
  const stride = Math.max(1, Math.floor(period / 50));
  let last = start;
  while (last + period < end + period) {
    const predicted = last + period;
    const ref = Math.round(last);
    if (ref - half < 0 || predicted + radius + half >= source.length) {
      marks.push(predicted);
      last = predicted;
      continue;
    }
    const score = (position: number) => {
      let dot = 0, aa = 0, bb = 0;
      for (let d = -half; d <= half; d += stride) {
        const a = source[ref + d];
        const b = source[position + d];
        dot += a * b; aa += a * a; bb += b * b;
      }
      return aa * bb > 1e-15 ? dot / Math.sqrt(aa * bb) : -2;
    };
    const p = Math.round(predicted);
    let best = p;
    let value = score(p);
    for (let delta = -radius; delta <= radius; delta += 2) {
      const v = score(p + delta);
      if (v > value) { best = p + delta; value = v; }
    }
    for (const candidate of [best - 1, best + 1]) {
      const v = score(candidate);
      if (v > value) { best = candidate; value = v; }
    }
    const left = score(best - 1), right = score(best + 1);
    const curvature = left - 2 * value + right;
    const fraction = curvature < -1e-8
      ? Math.max(-0.5, Math.min(0.5, 0.5 * (left - right) / curvature)) : 0;
    last = value >= 0.5 ? best + fraction : predicted;
    marks.push(last);
  }
  return marks;
}

/** Pitch-synchronous overlap/add: use the original waveform around each
 * pitch mark, but place those grains at the corrected pitch's period.
 * Fixed-hop resampling instead resets phase at every hop and can leave
 * a steady note at its original fundamental despite changing its waveform. */
export async function tuneBuffer(
  buffer: AudioBuffer,
  settings: TuneSettings,
  analysis: TuneAnalysis,
  onProgress?: (p: number) => void,
): Promise<TuneResult> {
  const sr = buffer.sampleRate;
  const sources = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, channel) =>
    buffer.getChannelData(channel));
  const out = sources.map((source) => new Float32Array(source));
  const strength = Math.min(100, Math.max(0, settings.strength)) / 100;
  const speed = Math.min(100, Math.max(1, settings.speed));
  const attackSamples = Math.max(1, sr * (0.42 * (1 - speed / 100) + 0.02));
  const notes = analysis.notes.map((n) => ({
    ...n,
    targetCents: nearestScaleCents(n.midi + n.cents / 100, settings.key, settings.scale) * strength,
  }));
  // Stronger correction reduces pitch variation somewhat, without
  // ironing out all vibrato. Speed also controls the onset ramp.
  const expression = 1 - 0.38 * strength * (0.45 + 0.55 * speed / 100);
  let nextYield = 0;
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const start = Math.max(0, Math.round(note.t * sr));
    const end = Math.min(buffer.length, Math.round((note.t + note.dur) * sr));
    const period = sr / note.hz;
    if (end - start < period * 4 || !Number.isFinite(period) || period < 2 || strength === 0) continue;

    const marks = pitchMarks(sources[0], start, end, period);
    const len = end - start;
    const grain = sources.map(() => new Float32Array(len));
    const weights = new Float32Array(len);
    let mark = 0;
    for (let center = start; center < end + period;) {
      while (mark + 1 < marks.length && Math.abs(marks[mark + 1] - center) < Math.abs(marks[mark] - center)) mark++;
      const localPeriod = mark + 1 < marks.length ? marks[mark + 1] - marks[mark] : period;
      const width = Math.max(period, localPeriod);
      const first = Math.max(start, Math.ceil(center - width));
      const last = Math.min(end, Math.ceil(center + width));
      for (let k = first; k < last; k++) {
        const delta = k - center;
        const w = 0.5 + 0.5 * Math.cos(Math.PI * delta / width);
        for (let c = 0; c < sources.length; c++) grain[c][k - start] += w * linearSample(sources[c], marks[mark] + delta);
        weights[k - start] += w;
      }
      const phase = Math.max(0, Math.min(1, (center - start) / attackSamples));
      const ramp = phase * phase * (3 - 2 * phase);
      const localCents = 1200 * Math.log2(period / localPeriod);
      const variation = Math.abs(localCents) < 125 ? localCents * (1 - expression) : 0;
      center += localPeriod / Math.pow(2, (note.targetCents - variation) * ramp / 1200);
      if (performance.now() >= nextYield) {
        onProgress?.(0.5 + 0.42 * Math.min(1, center / buffer.length));
        await yieldToUi();
        nextYield = performance.now() + 25;
      }
    }
    const fade = Math.max(period * 2, sr * 0.012);
    for (let k = 0; k < len; k++) {
      if (weights[k] < 0.15) continue;
      const gain = Math.min(1, k / fade, (len - 1 - k) / fade);
      for (let c = 0; c < sources.length; c++) {
        out[c][start + k] = sources[c][start + k] * (1 - gain) + grain[c][k] / weights[k] * gain;
      }
    }
  }

  let peak = 0;
  for (const channel of out) for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]));
  // Zero correction should be an exact bypass.
  if (strength > 0 && peak > 0.98) {
    const g = 0.98 / peak;
    for (const channel of out) for (let i = 0; i < channel.length; i++) channel[i] *= g;
  }
  onProgress?.(0.98);
  return { channels: out, sampleRate: sr, notes };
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
