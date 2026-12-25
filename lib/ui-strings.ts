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
  closingCheck: "Check your pitch again",
  startingMic: "Starting microphone…",
  stopMic: "Stop microphone",
  noteLabel: "Note",
  centsLabel: "cents off the note",
  gaugeLabel: "Chromatic scale, live pitch",
  keysLabel: "Piano reference, C3 to C5 — the key you sing is highlighted",
  levelLabel: "Mic level",
  micDenied: "No microphone could be opened — the browser blocked it. Allow microphone access in your browser for this site, then press Start microphone again.",
  micNone: "No microphone could be opened — none was found. Connect a microphone (a headset mic works) and press Start microphone again.",
  micBusy: "No microphone could be opened — another app is using it. Close that app, then press Start microphone again.",
  micFailed: "No microphone could be opened. Check that one is connected and not in use by another app, then try again.",
  // input and mode selection (each tool asks how to run: mic, or its built-in sample)
  inputLabel: "Input",
  inputMic: "Microphone",
  inputReference: "Reference tone A4",
  startReference: "Play reference tone",
  stopReference: "Stop the tone",
  sourceLabel: "Take",
  sourceRecord: "Record with microphone",
  sourceDemo: "Play the demo take",
  modeLabel: "Mode",
  modeMic: "Test with microphone",
  modeDemo: "Watch a demo run",
  playDemoRun: "Play the demo run",
  playDemoTake: "Play the demo take",
  stopPlayback: "Stop",
  demoTakeLine: "Demo take — four notes, two deliberately off: C4, E4, G4, C5.",
  demoRunLine: "Demo run — down to G3 and up to E5.",
  demoTakeChip: "Demo take",
  noteChipsLabel: "Notes in this take",
  rangeLine: "{low} – {high} is your range.",
  moreNotes: "+{count} more",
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
  exampleCredit: "Example recording: “Female vibrato 1” by Beetricks — CC0, via Wikimedia Commons.",
  // shared page chrome
  faqTitle: "Frequently asked questions",
  tuneNow: "Tune your voice now",
  rangeTestNow: "Open the tuner and start your microphone",
  closingRange: "Take the range test again",
  closingPhrase: "Record another phrase",
  tryItTuner: "Try it in Vocal Tuner",
  tryOnTuner: "Try it on the tuner",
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
  // pricing page: the billing toggle and the featured-plan marker
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  billingGroupLabel: "Billing period",
  planRecommended: "Recommended",
  // contact form states and field labels
  contactEmailLabel: "Your email",
  contactEmailPlaceholder: "you@example.com",
  contactMessageLabel: "Your message",
  contactMessagePlaceholder: "What the tuner showed, what you expected, and where it went wrong…",
  contactSend: "Send a message",
  contactSending: "Sending…",
  contactSent: "Your message was received. The owner reads every message and replies in the order messages arrive.",
  contactFail: "The message was not sent. Check your connection and try again.",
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
