// Pitch detection shared by the live tuner and the phrase tracer.
// Autocorrelation (ACF2+ style) over a window of the microphone signal:
// it runs on the device, in the page, and never sends audio anywhere.

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

/** The fundamental frequency of one frame, in Hz, or null when no clear pitch is present. */
export function detectPitch(buffer: Float32Array, sampleRate: number): number | null {
  const size = buffer.length;
  // RMS gate: silence and breath carry no usable pitch.
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / size);
  // 0.0035 so quiet mics and soft singing still register.
  if (rms < 0.0035) return null;

  // Prefix-sum energy: energy[k] = sum of buffer[i]^2 for i in [0, k).
  const energy = new Float64Array(size + 1);
  for (let i = 0; i < size; i++) energy[i + 1] = energy[i] + buffer[i] * buffer[i];

  // Full-range normalized autocorrelation (NSDF style): 1 at lag 0, in [-1, 1] elsewhere.
  const maxLag = Math.min(size - 2, Math.ceil(sampleRate / 60) + 1);
  if (maxLag < 2) return null;
  const c = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < size - lag; i++) sum += buffer[i] * buffer[i + lag];
    const denom = Math.sqrt(energy[size - lag] * (energy[size] - energy[lag]));
    c[lag] = denom > 0 ? sum / denom : 0;
  }

  // Find the first dip (the zero crossing between the zero-lag peak and the period peak).
  let d = 0;
  while (d < c.length - 1 && c[d] > c[d + 1]) d++;

  // Collect parabolically interpolated local peaks for sub-sample precision.
  const peaks: { lag: number; height: number }[] = [];
  for (let i = d; i < c.length - 1; i++) {
    const center = c[i];
    const left = c[i - 1];
    const right = c[i + 1];
    if (center > left && center > right && center > 0) {
      const curvature = left + right - 2 * center;
      const offset = (left - right) / (2 * curvature);
      const height = center - 0.5 * curvature * offset * offset;
      const lag = i + offset;
      const frequency = sampleRate / lag;
      // The singing voice sits roughly between C2 and C7.
      if (frequency >= 60 && frequency <= 2200) peaks.push({ lag, height });
    }
  }
  if (peaks.length === 0) return null;
  const bestHeight = Math.max(...peaks.map((p) => p.height));
  // 0.32 so quieter but still periodic voice passes the confidence check.
  if (bestHeight < 0.32) return null;
  // Earliest peak within 0.5% of the best: the first strong period, not a harmonic multiple.
  const peak = peaks.find((p) => p.height >= bestHeight * 0.995)!;
  return sampleRate / peak.lag;
}

export type NoteReading = {
  /** Note name with octave, e.g. "A4". */
  name: string;
  /** MIDI note number. */
  midi: number;
  /** Deviation from the nearest equal-tempered note, in cents (-50..50). */
  cents: number;
  frequency: number;
};

const midiFrequency = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** The note name of a MIDI note number, e.g. 69 → "A4". */
export function midiName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** The MIDI note number of a note name like "A4" or "A♯4", or null when unparseable. */
export function midiToNumber(name: string): number | null {
  const match = /^([A-G])(♯?)(\d)$/.exec(name);
  if (!match) return null;
  const pitch = NOTE_NAMES.indexOf(`${match[1]}${match[2]}` as (typeof NOTE_NAMES)[number]);
  if (pitch < 0) return null;
  return (Number(match[3]) + 1) * 12 + pitch;
}

/** Nearest note, octave and cents deviation for a frequency in Hz. */
export function toNote(frequency: number): NoteReading {
  const midiFloat = 12 * Math.log2(frequency / 440) + 69;
  const midi = Math.round(midiFloat);
  const cents = Math.round(100 * (midiFloat - midi));
  const name = midiName(midi);
  return { name, midi, cents, frequency };
}

/** Cents position mapped onto a 0..1 strip where 0 is 50 cents flat and 1 is 50 cents sharp. */
export function centsToUnit(cents: number): number {
  return Math.min(1, Math.max(0, (cents + 50) / 100));
}
