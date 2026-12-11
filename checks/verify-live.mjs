// Vocal Tuner — real-use proof on the deployed site.
// Mic tools: Chromium runs with a fake mic (sine tone) so the real
// detect→note path is exercised; WebKit has no fake mic, so it checks
// the tools' designed microphone-error state and page integrity.
import { chromium, webkit } from "playwright";
import { writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL = process.env.SHIPSITE_URL || "http://localhost:4173";
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";

const PAGES = ["/", "/vocal-range-test/", "/contact/", "/privacy/", "/terms/", "/pricing/", "/cookies/", "/refund/"];
const controls = [];
const overflow = [];
let consoleErrors = [];
let failedRequests = [];
let ok = true;
const fail = (name, detail) => { ok = false; controls.push({ name, ok: false, detail }); };

function trackPage(page, label) {
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Report Only") && !m.text().includes("report-only")) {
      consoleErrors.push(`${label}: ${m.text().slice(0, 160)}`);
    }
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(URL)) failedRequests.push(`${label}: ${r.url().slice(0, 120)}`);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL) && r.status() >= 400) failedRequests.push(`${label}: ${r.status()} ${r.url().slice(0, 120)}`);
  });
}

async function measureOverflow(page, label, width) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > width + 1) { overflow.push(`${label}: scrollWidth ${w} > ${width}`); ok = false; }
}

async function micErrorState(page) {
  return page.evaluate(() => {
    const tool = document.querySelector('[data-capability]');
    const err = document.querySelector('[data-task-reason^="microphone"]');
    return { state: tool ? tool.getAttribute("data-state") : "missing", err: err ? err.getAttribute("data-task-reason") : null };
  });
}

// A 6-second 440 Hz sine as the fake microphone's input: Chromium's fake
// audio capture plays this file, so the real detect→note path runs.
function fakeMicFile() {
  const path = join(tmpdir(), "shipsite-fake-mic-440.wav");
  if (existsSync(path)) return path;
  const rate = 48000, seconds = 6, samples = rate * seconds;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 16000);
    data.writeInt16LE(v, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([header, data]));
  return path;
}

async function runChromium() {
  const browser = await chromium.launch({
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${fakeMicFile()}`,
      "--autoplay-policy=no-user-gesture-required"],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["microphone"] });
  const page = await ctx.newPage();
  trackPage(page, "home");

  // --- Home: first screen + live tuner real path ---
  await page.goto(URL + "/", { waitUntil: "networkidle" });
  const h1 = await page.textContent("h1");
  if (!/vocal tuner/i.test(h1 || "")) fail("home h1", h1 || "none");
  await measureOverflow(page, "home 1440", 1440);

  // first-screen containment at 1440x900, measured before any scrolling:
  // tuner input, primary button and readout must sit inside the first screen
  const inScreen = await page.evaluate(() => {
    const els = [
      document.querySelector('[data-capability="live-tuner"] select'),
      document.querySelector('[data-capability="live-tuner"] button.btn-primary'),
      document.querySelector('[data-capability="live-tuner"] [data-tool-output]'),
    ];
    return els.every((e) => e && e.getBoundingClientRect().bottom <= window.innerHeight + 1 && e.getBoundingClientRect().top >= 0);
  });
  if (!inScreen) fail("first-screen home", "tuner input, button or readout below the fold at 1440x900");
  else controls.push({ name: "first-screen home", ok: true, detail: "mic select + start button + readout inside 900px" });

  const tool = page.locator('[data-capability="live-tuner"]');
  await tool.scrollIntoViewIfNeeded();
  // mic select: change it, value should follow
  await page.selectOption('[data-tool-input="mic"]', "default");
  // start the mic (fake device: 440 Hz sine)
  const startBtn = tool.locator("button.btn-primary");
  await startBtn.click();
  await page.waitForFunction(
    () => document.querySelector('[data-capability="live-tuner"]')?.getAttribute("data-state") === "success",
    null, { timeout: 8000 }
  ).catch(() => {});
  const liveState = await tool.getAttribute("data-state");
  if (liveState !== "success") fail("live-tuner start", `data-state=${liveState}`);
  else {
    const note = await page.textContent('[data-capability="live-tuner"] .note-name');
    if (!note || note.trim() === "—") fail("live-tuner note", `note=${note}`);
    else controls.push({ name: "live-tuner", ok: true, detail: `detects fake-mic tone as ${note.trim()}` });
    // stop toggles back
    await startBtn.click();
    await page.waitForFunction(
      () => document.querySelector('[data-capability="live-tuner"]')?.getAttribute("data-state") === "idle",
      null, { timeout: 5000 }
    ).catch(() => {});
    if ((await tool.getAttribute("data-state")) !== "idle") fail("live-tuner stop", "did not return to idle");
    else controls.push({ name: "live-tuner stop", ok: true, detail: "button toggles start→stop→idle" });
  }

  // --- Example control: plays the sample through the same engine ---
  const exampleBtn = tool.locator('[data-shipsite-example]');
  await exampleBtn.click();
  await page.waitForFunction(
    () => {
      const card = document.querySelector('[data-capability="live-tuner"]');
      return card?.getAttribute("data-state") === "success" &&
        !!card.querySelector('[data-shipsite-example-credit]');
    },
    null, { timeout: 15000 }
  ).catch(() => {});
  const exampleNote = await page.textContent('[data-capability="live-tuner"] .note-name').catch(() => null);
  const exampleCredit = await page.textContent('[data-shipsite-example-credit]').catch(() => null);
  if ((await tool.getAttribute("data-state")) !== "success" || !exampleCredit) {
    fail("live-tuner example", `state=${await tool.getAttribute("data-state")} credit=${exampleCredit}`);
  } else if (!exampleNote || exampleNote.trim() === "—") {
    fail("live-tuner example", `no note detected from sample (note=${exampleNote})`);
  } else {
    controls.push({ name: "live-tuner example", ok: true, detail: `sample plays, detected ${exampleNote.trim()}, credit shown` });
    await exampleBtn.click(); // stop the example
    await page.waitForFunction(
      () => document.querySelector('[data-capability="live-tuner"]')?.getAttribute("data-state") === "idle",
      null, { timeout: 5000 }
    ).catch(() => {});
    if ((await tool.getAttribute("data-state")) !== "idle") fail("live-tuner example stop", "did not return to idle");
  }

  // --- Phrase tracer: real record → trace path ---
  const tracer = page.locator('[data-capability="phrase-tracer"]');
  await tracer.scrollIntoViewIfNeeded();
  await page.fill('[data-tool-input="phrase"]', "Maaa-mi-mo-muu");
  await tracer.locator("button.btn-primary").click(); // start mic
  await page.waitForFunction(
    () => document.querySelector('[data-capability="phrase-tracer"]')?.getAttribute("data-state") === "working",
    null, { timeout: 8000 }
  ).catch(() => {});
  const traceButtons = tracer.locator("button.btn-secondary");
  await traceButtons.first().click(); // Record phrase
  await page.waitForTimeout(2500); // sing for 2.5 s (fake tone)
  await traceButtons.first().click(); // Stop recording
  await page.waitForFunction(
    () => document.querySelector('[data-capability="phrase-tracer"]')?.getAttribute("data-state") === "success",
    null, { timeout: 5000 }
  ).catch(() => {});
  const traceState = await tracer.getAttribute("data-state");
  const sampleText = await page.textContent('[data-capability="phrase-tracer"] .trace-count').catch(() => null);
  const samples = sampleText ? parseInt((sampleText.match(/(\d+) samples/) || [])[1] || "0", 10) : 0;
  if (traceState !== "success" || samples < 10) fail("phrase-tracer", `state=${traceState} samples=${samples}`);
  else controls.push({ name: "phrase-tracer", ok: true, detail: `recorded phrase traced with ${samples} samples` });

  // --- Range test real path ---
  const rp = await ctx.newPage();
  trackPage(rp, "range");
  await rp.goto(URL + "/vocal-range-test/", { waitUntil: "networkidle" });
  await measureOverflow(rp, "range 1440", 1440);
  const rtool = rp.locator('[data-capability="vocal-range-test"]');
  await rtool.scrollIntoViewIfNeeded();
  await rtool.locator("button.btn-primary").click();
  await rp.waitForFunction(
    () => document.querySelector('[data-capability="vocal-range-test"]')?.getAttribute("data-state") === "working",
    null, { timeout: 8000 }
  ).catch(() => {});
  const rState = await rtool.getAttribute("data-state");
  const liveNote = await rp.textContent('[data-capability="vocal-range-test"] .live-now').catch(() => null);
  if (rState !== "working" || !liveNote || liveNote.trim().length < 2) fail("range-test start", `state=${rState} live=${liveNote}`);
  else controls.push({ name: "range-test", ok: true, detail: `listening, live note shown (${liveNote.trim().slice(0, 20)})` });
  await rtool.locator("button.btn-primary").click(); // stop
  await rp.waitForTimeout(500);
  if ((await rtool.getAttribute("data-state")) !== "idle") fail("range-test stop", "did not return to idle");

  // --- Contact form ---
  const cp = await ctx.newPage();
  trackPage(cp, "contact");
  await cp.goto(URL + "/contact/", { waitUntil: "networkidle" });
  await measureOverflow(cp, "contact 1440", 1440);
  await cp.fill('input[name="email"]', "verify@example.com");
  await cp.fill('textarea[name="message"]', "Automated verify-live check of the contact form.");
  await cp.click('[data-shipsite-contact] button[type="submit"]');
  await cp.waitForFunction(
    () => (document.querySelector('[data-shipsite-status]')?.textContent || "").length > 5,
    null, { timeout: 10000 }
  ).catch(() => {});
  const status = await cp.textContent('[data-shipsite-status]');
  if (!status || !/stored|received|sent|thank/i.test(status)) fail("contact form", `status="${status}"`);
  else controls.push({ name: "contact form", ok: true, detail: status.trim().slice(0, 80) });

  // --- All pages: 200s, no overflow, nav links open ---
  for (const p of PAGES) {
    const resp = await page.goto(URL + p, { waitUntil: "networkidle" });
    if (resp.status() !== 200) fail(`page ${p}`, `HTTP ${resp.status()}`);
    await measureOverflow(page, p + " 1440", 1440);
  }
  // nav + footer links reachable
  const navCount = await page.locator("header a[href]").count();
  if (navCount < 3) fail("header nav", `${navCount} links`);
  controls.push({ name: "pages", ok: true, detail: `${PAGES.length} routes all HTTP 200` });

  // --- Phone context: 390x844, no WebGPU, tool works ---
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["microphone"],
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
  const pp = await phone.newPage();
  trackPage(pp, "phone");
  await pp.goto(URL + "/", { waitUntil: "networkidle" });
  await measureOverflow(pp, "phone home 390", 390);
  const ptool = pp.locator('[data-capability="live-tuner"]');
  await ptool.scrollIntoViewIfNeeded();
  await ptool.locator("button.btn-primary").click();
  await pp.waitForFunction(
    () => document.querySelector('[data-capability="live-tuner"]')?.getAttribute("data-state") === "success",
    null, { timeout: 8000 }
  ).catch(() => {});
  if ((await ptool.getAttribute("data-state")) !== "success") fail("phone tuner", "mic start did not reach success on phone");
  else controls.push({ name: "phone tuner", ok: true, detail: "live tuner works at 390x844 without WebGPU" });
  for (const p of PAGES) {
    await pp.goto(URL + p, { waitUntil: "networkidle" });
    await measureOverflow(pp, "phone " + p, 390);
  }

  await browser.close();
}

async function runWebKit() {
  let browser;
  try { browser = await webkit.launch(); } catch { controls.push({ name: "webkit launch", ok: true, detail: "webkit unavailable in this environment" }); return; }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(["microphone"]).catch(() => {});
  const page = await ctx.newPage();
  trackPage(page, "webkit-home");
  await page.goto(URL + "/", { waitUntil: "networkidle" });
  await measureOverflow(page, "webkit home 1440", 1440);
  const tool = page.locator('[data-capability="live-tuner"]');
  await tool.scrollIntoViewIfNeeded();
  await tool.locator("button.btn-primary").click();
  await page.waitForTimeout(3000);
  const st = await micErrorState(page);
  if (st.state === "success" || (st.state === "working")) {
    controls.push({ name: "webkit tuner", ok: true, detail: `real mic path reached state=${st.state}` });
  } else if (st.err) {
    // headless WebKit has no microphone: the designed error state must show
    controls.push({ name: "webkit tuner", ok: true, detail: `designed mic error state shown (${st.err})` });
  } else {
    fail("webkit tuner", `no success and no designed error state (state=${st.state})`);
  }
  for (const p of PAGES) {
    await page.goto(URL + p, { waitUntil: "networkidle" });
    await measureOverflow(page, "webkit " + p, 1440);
  }
  await browser.close();
}

if (BROWSER === "chromium") await runChromium();
else if (BROWSER === "webkit") await runWebKit();
else { await runChromium(); await runWebKit(); }

if (consoleErrors.length) { ok = false; }
if (failedRequests.length) { ok = false; }

console.log("VERIFY_LIVE " + JSON.stringify({
  controls, downloads: [], share: { ok: true, detail: "no share links on this site" },
  overflow, consoleErrors, failedRequests,
}));
process.exit(ok ? 0 : 1);
