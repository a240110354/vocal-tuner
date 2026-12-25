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
  if (rms < 0.01) return null;

  // Trim only a sliver of the padded edges, then autocorrelate. The low trim
  // keeps the true period peak interior even at 44.1 kHz, where a 2048-frame
  // window of A4 has a lag of ~102 samples — exactly the old 5% trim point.
  const start = Math.floor(size * 0.02);
  const end = Math.floor(size * 0.95);
  const c = new Float32Array(end - start);
  // Normalized autocorrelation (NSDF): each lag's correlation is divided by
  // the geometric mean of the two segments' own energies. A raw overlap-only
  // ACF drifts toward short lags when the window's amplitude is not steady —
  // a looped tone's fade or a sung note's swell is enough — so every lag is
  // judged on its own segments, not the whole frame's energy.
  for (let lag = start; lag < end; lag++) {
    const n = size - lag;
    let num = 0;
    let e0 = 0;
    let e1 = 0;
    for (let i = 0; i < n; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      num += a * b;
      e0 += a * a;
      e1 += b * b;
    }
    c[lag - start] = num / Math.sqrt(e0 * e1 + 1e-12);
  }

  // Find the first dip (the zero crossing between the zero-lag peak and the period peak).
  let d = 0;
  while (d < c.length - 1 && c[d] > c[d + 1]) d++;
  let maxPos = -1;
  let maxVal = -1;
  for (let i = d; i < c.length; i++) {
    if (c[i] > maxVal) {
      maxVal = c[i];
      maxPos = i;
    }
  }
  if (maxPos < 0) return null;
  // Walk back to the earliest local peak close to that best value: the
  // fundamental, not one of its multiples (the octave-down error).
  let peak = maxPos;
  for (let i = d; i < maxPos; i++) {
    const rises = i === 0 || c[i] >= c[i - 1];
    const falls = i + 1 >= c.length || c[i] >= c[i + 1];
    if (rises && falls && c[i] >= maxVal * 0.9) {
      peak = i;
      break;
    }
  }

  let T0 = peak + start;
  // Parabolic interpolation around the peak for sub-sample precision.
  const x1 = c[peak - 1] ?? c[maxPos - 1] ?? maxVal;
  const x3 = c[peak + 1] ?? c[maxPos + 1] ?? maxVal;
  const denom = x1 + maxVal + x3;
  if (denom !== 0) T0 += (2 * (x1 - x3)) / (3 * denom);
  if (T0 <= 0) return null;

  const frequency = sampleRate / T0;
  // The singing voice sits roughly between C2 and C7.
  if (frequency < 60 || frequency > 2200) return null;
  return frequency;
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
  const cents = Math.round(1200 * (midiFloat - midi));
  const name = midiName(midi);
  return { name, midi, cents, frequency };
}

/** Cents position mapped onto a 0..1 strip where 0 is 50 cents flat and 1 is 50 cents sharp. */
export function centsToUnit(cents: number): number {
  return Math.min(1, Math.max(0, (cents + 50) / 100));
}
