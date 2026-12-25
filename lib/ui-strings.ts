// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  skipToContent: "Skip to content",
  menuLabel: "Menu",
  homeLabel: "Vocal Tuner home",
  // live tuner
  tunerLabel: "Live tuner",
  micLabel: "Microphone",
  micDefault: "Default microphone",
  startMic: "Start microphone",
  startingMic: "Starting microphone…",
  stopMic: "Stop microphone",
  noteLabel: "Note",
  centsLabel: "cents off the note",
  gaugeLabel: "Chromatic scale, live pitch",
  keysLabel: "Piano reference, C3 to C5 — the key you sing is highlighted",
  levelLabel: "Mic level",
  micDenied: "No microphone could be opened. Check that one is connected and not in use by another app, then try again — if the browser blocked access, allow the microphone for this site and press Start microphone again.",
  micFailed: "No microphone could be opened. Check that one is connected and not in use by another app, then try again.",
  micInputLabel: "Microphone",
  micDefaultOption: "Default microphone",
  // phrase tracer
  tracerLabel: "Phrase tracer",
  phraseLabel: "What you sang",
  phrasePlaceholder: "Sing after pressing Record phrase",
  recordPhrase: "Record phrase",
  stopRecording: "Stop recording",
  recordingHint: "Recording — sing one phrase now, then press Stop recording.",
  traceTitle: "Your phrase, note by note",
  liveTraceTitle: "Your pitch line, live",
  liveTraceHint: "Live — sing and watch your pitch line draw itself.",
  traceEmpty: "No sung pitch was picked up. Sing closer to the microphone and try again.",
  traceFlat: "Flat",
  traceSharp: "Sharp",
  traceLegend: "Legend",
  needMicFirst: "Start microphone first — the tracer records from the microphone you start there.",
  // range test
  rangeLabel: "Vocal range test",
  rangeIdleHint: "Press Start microphone, sing your lowest comfortable note, then glide up to your highest and watch the range fill in.",
  rangeOutputLabel: "Your range",
  rangeLowest: "Lowest note",
  rangeHighest: "Highest note",
  rangeNone: "No sustained note long enough to name yet. Hold each note for about a second.",
  rangeNotes: "notes",
  rangeReset: "Start again",
  rangeDownload: "Download result",
  // example recording
  tryExample: "Hear the example",
  stopExample: "Stop the example",
  exampleFallback: "No microphone was available, so the tool is running on an example recording instead.",
  exampleCredit: "Example recording: “Female vibrato 1” by Beetricks — CC0, via Wikimedia Commons.",
  // shared page chrome
  faqTitle: "Frequently asked questions",
  tuneNow: "Tune your voice now",
  rangeTestNow: "Open the tuner and start your microphone",
  openFreeTuner: "Open the free tuner",
  comingSoon: "Coming soon",
  // recording deck: the tuner and the phrase trace share one instrument
  takeChip: "Take {slot}",
  recordTake: "Record take {slot}",
  rerecordTake: "Re-record take {slot}",
  playWord: "Play",
  pauseWord: "Pause",
  positionLabel: "Playback position",
  positionHint: "Tap the trace to hear that moment.",
  inTunePct: "{pct}% in tune",
  takeSummary: "{pct}% in tune · {length} · {low}–{high}",
  legendInTune: "in tune",
  legendFlat: "flat",
  legendSharp: "sharp",
  compareTitle: "Two takes, compared",
  compareTake: "Take {slot}",
  compareLine: "{pct}% in tune · {length} · {range}",
  overlayHint: "Take {active} drawn solid, take {other} underneath.",
  recCapHint: "Recording stops itself at 30 seconds.",
  savedNote: "This take stays in your browser.",
  restoredNote: "Loaded your last take from this browser.",
  downloadAudio: "Download audio",
  downloadText: "Download result",
  unsteadyWord: "unsteady",
  semitonesWord: "semitones",
  privacyNote: "Recordings stay in the visitor's browser until they clear them; nothing is stored on a server.",
  replayNow: "Replaying",
  premiumOfferButton: "Start Pro — $3 first month",
  premiumOfferTerms: "Then $6/month · cancel anytime.",
  clearTakes: "Clear recordings",

  // File tuner (vocal-pitch-tuner on the home deck)
  fileChoose: "Choose file",
  fileDropHint: "Drop a vocal recording here or choose a file — it never leaves this page.",
  fileFormats: "WAV, MP3, M4A, OGG, FLAC · free tuner takes up to {mins}",
  fileNotAudio: "That file is not an audio file Vocal Tuner can read. Try a WAV or MP3 recording.",
  fileTooLong: "This file runs {len} — the free tuner takes up to {mins}.",
  fileDecodeError: "This audio could not be opened in your browser. Try exporting it as WAV or MP3.",
  keyLabel: "Key",
  scaleLabel: "Scale",
  scaleMajor: "Major",
  scaleMinor: "Minor",
  strengthLabel: "Correction strength",
  speedLabel: "Retune speed",
  tuneIt: "Tune it",
  tuneNotReady: "Add a vocal recording first",
  tuneAgain: "Tune again",
  processingLabel: "Tuning…",
  stageAnalyzing: "Reading the notes in your recording…",
  stageTuning: "Correcting the pitch toward {key} {scale}…",
  stageFinishing: "Finishing the corrected audio…",
  tunedSummary: "{n} notes · average {cents} cents off · {pct}% in tune",
  tunedRangeLine: "Range {low}–{high}",
  playOriginal: "Play original",
  playTuned: "Play tuned",
  exportWav: "Export WAV",
  exportedNote: "Saved as {name}.",
  legendBefore: "before",
  legendAfter: "after",
  notesWord: "notes",
  sourceReadyLabel: "Ready to tune",
  nextStepTitle: "Now hear how your voice sits inside a phrase",
  nextStepBody: "The range test records a phrase in your browser, draws every note with its cents, and names your lowest and highest.",
  nextStepCta: "Open the range test",
  resetWord: "Reset",
  limitCardTitle: "This file runs {len} — past the free tuner's {mins}",
  limitCardLine: "Pro tunes files up to 10 minutes, in your key, with practice history kept.",
  waitDismiss: "Not now",
  limitDismiss: "Not now",

  // File tuner: options, result, sharing
  moreOptions: "More options",
  orSingLive: "Or sing live — the tuner follows your voice",
  laneTitle: "Your notes, before and after",
  laneAriaLabel: "Pitch lane: every detected note and how far off it was",
  trimWorkaround: "Or trim the file under 3:00 and tune it here for free.",
  planFree: "Free",
  planPro: "Pro",
  tuneThisTake: "Tune this take",
  shareTitle: "Share this take",
  shareLine: "I sang {pct}% in tune, range {low}–{high} — checked with Vocal Tuner.",
  shareX: "Share on X",
  shareFacebook: "Share on Facebook",
  shareWhatsApp: "Share on WhatsApp",
  shareReddit: "Post to Reddit",
  shareCopy: "Copy link",
  shareCopied: "Link copied",
  shareDownload: "Download the share card",
  shareCardAlt: "Share card: this take's summary with its pitch trace",
  exportFailed: "The WAV could not be saved. Try again — your take is untouched.",
  laneEmptyHint: "Pick a vocal file — WAV, MP3, M4A, OGG or FLAC.",
  fileNoNotes: "No clear notes were found in this file — try a cleaner vocal recording.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
