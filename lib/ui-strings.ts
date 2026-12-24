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
  micDenied: "The microphone was not granted. Allow microphone access in your browser for this site, then press Start microphone again.",
  micFailed: "No microphone could be opened. Check that one is connected and not in use by another app, then try again.",
  micUnavailable: "No microphone was found. Connect one, or allow a microphone for this site in your browser settings, then press Start microphone again.",
  // phrase tracer
  tracerLabel: "Phrase tracer",
  phraseLabel: "What you sang",
  phrasePlaceholder: "Sing after pressing Record phrase",
  recordPhrase: "Record phrase",
  stopRecording: "Stop recording",
  recordingHint: "Recording — sing one phrase now, then press Stop recording.",
  traceTitle: "Your phrase, note by note",
  liveTraceHeading: "Your pitch line, live",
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
  exampleButton: "Play example",
  stopExample: "Stop the example",
  exampleCredit: "Example recording: “Female vibrato 1” by Beetricks — CC0, via Wikimedia Commons.",
  exampleFallback: "No microphone was available, so the tool is running on an example recording instead.",
  exampleFailed: "The example recording could not be played. Press Play example to try again.",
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
  downloadAudio: "Download audio (WAV)",
  downloadText: "Download result",
  downloadPitchCsv: "Download pitch report (CSV)",
  premiumLock: "Premium",
  lastTakeTitle: "Your last take",
  pitchTraceLabel: "Pitch trace",
  shareTitle: "Share (free)",
  shareCopy: "Copy link",
  shareCopied: "Copied!",
  shareText: "I tuned my singing with the free online Vocal Tuner — live pitch trace, piano keys, no sign-up.",
  shareLabel: "Share the Vocal Tuner",
  gateTitle: "Keep this recording",
  gateLead: "Downloading a take is Premium's to keep.",
  gateBullet1: "Download up to 100 recordings a month",
  gateBullet2: "Practice history saved to your account, on any device",
  gateBullet3: "Sync between your phone and laptop (up to 5 devices)",
  signInToDownload: "Sign in with Google to download",
  gateComingSoon: "Premium ($6/month) is coming soon — downloads open with it.",
  seePlans: "See plans",
  unsteadyWord: "unsteady",
  semitonesWord: "semitones",
  privacyNote: "Recordings stay in the visitor's browser until they clear them; nothing is stored on a server unless the member explicitly saves to history. Downloading a take is Premium's to keep.",
  replayNow: "Replaying",
  premiumOfferButton: "Get Premium — $6/month",
  premiumOfferTerms: "Renews at $6/month · cancel anytime.",
  clearTakes: "Clear recordings",
  shareModalTitle: "Share your take",
  shareModalHint: "Your result is drawn into this card automatically — share it in one tap.",
  shareModalImage: "Share card: your pitch trace with in-tune, flat and sharp notes marked, and your take's stats",
  shareSaveImage: "Save image",
  shareClose: "Close share window",
  shareDeviceUnsupported: "Direct sharing is not available in this browser — the card was saved for you; attach it in the window that opened.",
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
