// The example recording shared by the tuner, the phrase tracer and the range
// test: a CC0 female chest-voice sample from Wikimedia Commons, decoded in
// the browser and fed through the same analyser the microphone uses. Nothing
// is uploaded and nothing else about the tool changes when it plays.

const EXAMPLE_URL = "/samples/female-vibrato.wav";

let sampleBytes: Promise<ArrayBuffer> | null = null;

function fetchExample(): Promise<ArrayBuffer> {
  sampleBytes ??= fetch(EXAMPLE_URL).then((res) => {
    if (!res.ok) throw new Error(`example_fetch_${res.status}`);
    return res.arrayBuffer();
  });
  return sampleBytes;
}

/** Loop the example recording through `analyser` (and, unless `audible` is
 * false, out to the speakers). Returns the source so the caller can stop it. */
export async function playExampleThrough(
  ctx: AudioContext,
  analyser: AnalyserNode,
  options?: { audible?: boolean },
): Promise<AudioBufferSourceNode> {
  const bytes = await fetchExample();
  // decodeAudioData detaches its input, so hand it a private copy.
  const audio = await ctx.decodeAudioData(bytes.slice(0));
  const source = ctx.createBufferSource();
  source.buffer = audio;
  source.loop = true;
  source.connect(analyser);
  if (options?.audible !== false) {
    const gain = ctx.createGain();
    gain.gain.value = 0.85;
    source.connect(gain);
    gain.connect(ctx.destination);
  }
  source.start();
  return source;
}

/** Stop and dispose an example source; safe to call twice. */
export function stopExampleSource(source: AudioBufferSourceNode | null): void {
  try {
    source?.stop();
  } catch {
    // already stopped when its context closed
  }
}
