// Reference test for the owner's pitch patch (lib/pitch.ts).
// Run with: node --experimental-strip-types checks/pitch-reference.mjs
// Pure node assert — no microphone, no browser: synthetic frames only.
import assert from "node:assert/strict";
import { detectPitch, toNote } from "../lib/pitch.ts";

const midiFrequency = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// --- toNote: exact cents round-trips ---
for (const midi of [48, 60, 69, 81]) {
  for (const cents of [-49, -25, 0, 25, 49]) {
    const reading = toNote(midiFrequency(midi) * Math.pow(2, cents / 1200));
    assert.equal(reading.midi, midi, `midi drift at ${midi} ${cents}c`);
    assert.equal(reading.cents, cents, `cents drift at ${midi} ${cents}c`);
  }
}

// --- toNote: ±51 boundary rolls to the neighbouring note ---
const sharp = toNote(midiFrequency(69) * Math.pow(2, 51 / 1200));
assert.equal(sharp.midi, 70, "+51c must roll up to the next note");
assert.equal(sharp.cents, -49, "+51c must read -49c on the next note");
const flat = toNote(midiFrequency(69) * Math.pow(2, -51 / 1200));
assert.equal(flat.midi, 68, "-51c must roll down to the previous note");
assert.equal(flat.cents, 49, "-51c must read +49c on the previous note");

// --- toNote: ±600 sweep always lands within ±50 cents ---
for (let cents = -600; cents <= 600; cents += 25) {
  const reading = toNote(midiFrequency(60) * Math.pow(2, cents / 1200));
  assert.ok(
    Math.abs(reading.cents) <= 50,
    `${cents}c read as ${reading.cents}c on ${reading.name}`
  );
}

// --- detectPitch: silence and seeded noise carry no pitch ---
assert.equal(detectPitch(new Float32Array(2048), 44100), null, "silence");
let seed = 0x2f6e2b1;
const rand = () => {
  // deterministic LCG so the test is reproducible
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000 - 0.5;
};
const noise = new Float32Array(2048);
for (let i = 0; i < noise.length; i++) noise[i] = rand() * 0.8;
assert.equal(detectPitch(noise, 44100), null, "seeded noise");

// --- synthetic tuner frames: 2 rates x 11 notes x 4 mixes x 3 phases ---
const rates = [44100, 48000];
const midis = [36, 45, 57, 60, 64, 69, 72, 76, 81, 84, 96];
const mixes = [
  [1],
  [1, 0.5],
  [1, 0.6, 0.3],
  [0.6, 1, 0.4, 0.2],
];
const phases = [0, Math.PI / 3, (2 * Math.PI) / 5];
const frameSize = 2048;
let frames = 0;
for (const rate of rates) {
  for (const midi of midis) {
    const f0 = midiFrequency(midi);
    for (const mix of mixes) {
      for (const phase of phases) {
        const buf = new Float32Array(frameSize);
        for (let i = 0; i < frameSize; i++) {
          const t = i / rate;
          let v = 0;
          for (let k = 0; k < mix.length; k++) {
            v += mix[k] * Math.sin(2 * Math.PI * f0 * (k + 1) * t + phase);
          }
          buf[i] = v;
        }
        // normalise so a natural singing level clears the RMS gate
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
        for (let i = 0; i < frameSize; i++) buf[i] = (buf[i] / peak) * 0.5;

        const detected = detectPitch(buf, rate);
        assert.notEqual(detected, null, `no pitch: ${rate}Hz midi ${midi} mix ${mix}`);
        const reading = toNote(detected);
        assert.equal(reading.midi, midi, `octave: ${rate}Hz midi ${midi} -> ${reading.name}`);
        const errorCents = 1200 * Math.log2(detected / f0);
        assert.ok(
          Math.abs(errorCents) < 3,
          `pitch error ${errorCents.toFixed(2)}c at ${rate}Hz midi ${midi} (${reading.name})`
        );
        frames++;
      }
    }
  }
}

// --- quiet voice: soft frames above the lowered 0.0035 silence gate still detect ---
let quietFrames = 0;
for (const rate of rates) {
  for (const midi of [57, 64, 69]) {
    const f0 = midiFrequency(midi);
    const buf = new Float32Array(frameSize);
    for (let i = 0; i < frameSize; i++) {
      const t = i / rate;
      buf[i] = Math.sin(2 * Math.PI * f0 * t) + 0.5 * Math.sin(2 * Math.PI * 2 * f0 * t);
    }
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v));
    // peak 0.01 -> RMS ≈ 0.008: a soft voice above the 0.0035 gate
    for (let i = 0; i < frameSize; i++) buf[i] = (buf[i] / peak) * 0.01;
    const detected = detectPitch(buf, rate);
    assert.notEqual(detected, null, `quiet frame undetected: ${rate}Hz midi ${midi}`);
    assert.equal(toNote(detected).midi, midi, `quiet octave: ${rate}Hz midi ${midi}`);
    quietFrames++;
  }
}
// --- below the 0.0035 gate stays silent ---
const belowBuf = new Float32Array(frameSize);
for (let i = 0; i < frameSize; i++) {
  belowBuf[i] = 0.002 * Math.sin(2 * Math.PI * midiFrequency(69) * (i / 44100)); // RMS ≈ 0.0014
}
assert.equal(detectPitch(belowBuf, 44100), null, "below the 0.0035 gate must stay silent");

console.log(
  `PASS: ${frames} synthetic tuner frames within 3 cents; note boundaries, silence, and noise checked (${quietFrames} quiet frames above the lowered gate)`
);
