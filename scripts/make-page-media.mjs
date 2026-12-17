// Renders the design-direction asset plan's four page-media entries as
// original flat-vector PNGs at their planned paths. Run: node scripts/make-page-media.mjs
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const C = {
  bg: "#12312f",
  bgDeep: "#0d2624",
  surface: "#1b4441",
  surface2: "#245550",
  text: "#f3efe6",
  muted: "#a9c6bf",
  accent: "#f2b23e",
  accentDeep: "#d99a25",
  skin: "#d9a06b",
  hair: "#2a1c05",
};

// A singer mid-phrase at home in the evening, eyes closed, one hand raised to
// an ear, laptop open on the table. Tall panel.
const hero = `
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
  <defs>
    <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.bgDeep}"/>
      <stop offset="0.55" stop-color="${C.bg}"/>
      <stop offset="1" stop-color="${C.surface}"/>
    </linearGradient>
    <radialGradient id="lamp" cx="0.72" cy="0.3" r="0.6">
      <stop offset="0" stop-color="${C.accent}" stop-opacity="0.5"/>
      <stop offset="1" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="900" height="1200" fill="url(#dusk)"/>
  <rect width="900" height="1200" fill="url(#lamp)"/>
  <rect x="560" y="120" width="220" height="300" rx="14" fill="${C.surface2}" opacity="0.85"/>
  <rect x="578" y="140" width="184" height="260" rx="10" fill="${C.accent}" opacity="0.28"/>
  <path d="M700 130 v290 M560 270 h220" stroke="${C.bgDeep}" stroke-width="10"/>
  <ellipse cx="330" cy="1080" rx="420" ry="70" fill="${C.bgDeep}" opacity="0.6"/>
  <rect x="120" y="880" width="430" height="26" rx="13" fill="${C.hair}"/>
  <rect x="150" y="906" width="30" height="160" rx="8" fill="${C.hair}"/>
  <rect x="480" y="906" width="30" height="160" rx="8" fill="${C.hair}"/>
  <path d="M250 906 L200 700 L280 700 L300 906 Z" fill="${C.hair}" opacity="0.9"/>
  <path d="M470 906 L520 700 L440 700 L420 906 Z" fill="${C.hair}" opacity="0.9"/>
  <path d="M270 906 Q300 640 360 640 Q430 640 450 906 Z" fill="${C.surface2}"/>
  <circle cx="360" cy="560" r="72" fill="${C.skin}"/>
  <path d="M288 545 Q292 460 360 458 Q428 460 432 545 Q400 500 360 505 Q320 500 288 545 Z" fill="${C.hair}"/>
  <path d="M330 566 Q340 576 352 568" stroke="${C.hair}" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M384 566 Q392 574 402 566" stroke="${C.hair}" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M344 610 Q360 622 376 610" stroke="${C.hair}" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M430 600 Q490 580 500 640 Q506 680 470 660" fill="none" stroke="${C.skin}" stroke-width="26" stroke-linecap="round"/>
  <path d="M300 700 Q290 760 320 800" fill="none" stroke="${C.skin}" stroke-width="24" stroke-linecap="round"/>
  <path d="M400 700 Q440 780 430 860" fill="none" stroke="${C.skin}" stroke-width="24" stroke-linecap="round"/>
  <path d="M414 880 L414 700 L500 660 L560 700 L560 880 Z" fill="${C.surface}" stroke="${C.muted}" stroke-width="6"/>
  <path d="M414 700 L560 700" stroke="${C.muted}" stroke-width="6"/>
  <ellipse cx="487" cy="868" rx="52" ry="12" fill="${C.bgDeep}"/>
  <circle cx="360" cy="700" r="10" fill="${C.accent}" opacity="0.9"/>
</svg>`;

// A phone propped against books on a desk in a quiet corner, headphones
// beside it. Landscape panel.
const phone = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="wallp" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.bgDeep}"/>
      <stop offset="1" stop-color="${C.bg}"/>
    </linearGradient>
    <radialGradient id="cornerlamp" cx="0.5" cy="0.45" r="0.7">
      <stop offset="0" stop-color="${C.accent}" stop-opacity="0.4"/>
      <stop offset="1" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#wallp)"/>
  <rect width="1200" height="800" fill="url(#cornerlamp)"/>
  <ellipse cx="600" cy="740" rx="560" ry="60" fill="${C.bgDeep}" opacity="0.6"/>
  <rect x="120" y="640" width="960" height="30" rx="10" fill="${C.hair}"/>
  <rect x="360" y="520" width="200" height="34" rx="8" fill="${C.accentDeep}"/>
  <rect x="375" y="486" width="180" height="34" rx="8" fill="${C.muted}"/>
  <rect x="392" y="452" width="160" height="34" rx="8" fill="${C.accent}"/>
  <path d="M430 452 L430 300 L590 340 L590 520 L430 520" fill="${C.surface}" stroke="${C.muted}" stroke-width="8" transform="translate(0,120) scale(1,0.85)"/>
  <rect x="428" y="268" width="150" height="300" rx="22" fill="${C.surface2}" stroke="${C.muted}" stroke-width="6"/>
  <rect x="444" y="292" width="118" height="252" rx="12" fill="${C.accent}" opacity="0.85"/>
  <path d="M470 470 Q503 430 536 470" stroke="${C.surface}" stroke-width="8" fill="none" stroke-linecap="round"/>
  <circle cx="478" cy="348" r="10" fill="${C.surface}"/>
  <circle cx="528" cy="348" r="10" fill="${C.surface}"/>
  <path d="M700 640 Q700 500 760 480 Q820 500 820 640" fill="none" stroke="${C.hair}" stroke-width="16" stroke-linecap="round"/>
  <circle cx="742" cy="470" r="26" fill="${C.hair}"/>
  <circle cx="778" cy="470" r="26" fill="${C.hair}"/>
  <rect x="880" y="560" width="160" height="80" rx="16" fill="${C.surface2}" opacity="0.9"/>
  <ellipse cx="130" cy="640" rx="90" ry="14" fill="${C.bgDeep}" opacity="0.7"/>
</svg>`;

// A singer at a piano sliding down to a low note, one hand on the keyboard.
// Landscape panel.
const lownote = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="rooml" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.bgDeep}"/>
      <stop offset="1" stop-color="${C.bg}"/>
    </linearGradient>
    <radialGradient id="keysglow" cx="0.5" cy="0.85" r="0.6">
      <stop offset="0" stop-color="${C.accent}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#rooml)"/>
  <rect width="1200" height="800" fill="url(#keysglow)"/>
  <ellipse cx="600" cy="760" rx="560" ry="50" fill="${C.bgDeep}" opacity="0.6"/>
  <rect x="80" y="430" width="1040" height="150" rx="14" fill="${C.surface2}"/>
  <rect x="80" y="580" width="1040" height="30" rx="8" fill="${C.hair}"/>
  <rect x="130" y="610" width="34" height="140" rx="8" fill="${C.hair}"/>
  <rect x="1020" y="610" width="34" height="140" rx="8" fill="${C.hair}"/>
  ${Array.from({ length: 21 }, (_, i) => `<rect x="${110 + i * 48}" y="430" width="40" height="140" rx="4" fill="${C.text}"/>`).join("")}
  ${Array.from({ length: 18 }, (_, i) => `<rect x="${134 + i * 48 + (i % 7 === 2 || i % 7 === 6 ? 24 : 0)}" y="430" width="22" height="88" rx="3" fill="${C.bgDeep}" transform="translate(24,0)"/>`).join("")}
  <path d="M430 430 Q430 300 560 300 Q690 300 690 430 Z" fill="${C.surface2}"/>
  <circle cx="560" cy="240" r="66" fill="${C.skin}"/>
  <path d="M494 228 Q498 150 560 148 Q622 150 626 228 Q600 190 560 194 Q520 190 494 228 Z" fill="${C.hair}"/>
  <path d="M532 250 Q542 258 552 252" stroke="${C.hair}" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M580 250 Q588 256 596 250" stroke="${C.hair}" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M544 284 Q560 292 576 284" stroke="${C.hair}" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M660 330 Q740 380 780 420" fill="none" stroke="${C.skin}" stroke-width="26" stroke-linecap="round"/>
  <path d="M690 400 Q740 420 780 424" fill="none" stroke="${C.skin}" stroke-width="20" stroke-linecap="round"/>
  <circle cx="780" cy="424" r="14" fill="${C.accent}"/>
  <path d="M880 160 Q960 220 1040 180" fill="none" stroke="${C.muted}" stroke-width="8" stroke-linecap="round" opacity="0.5"/>
  <path d="M900 200 Q980 260 1060 220" fill="none" stroke="${C.muted}" stroke-width="8" stroke-linecap="round" opacity="0.35"/>
</svg>`;

// A close-up of a singer humming a warm-up, mouth and jaw relaxed, sheet
// music softly out of focus behind. Square panel.
const warmup = `
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
  <defs>
    <linearGradient id="warmbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.bgDeep}"/>
      <stop offset="1" stop-color="${C.surface}"/>
    </linearGradient>
    <radialGradient id="warmlamp" cx="0.3" cy="0.25" r="0.7">
      <stop offset="0" stop-color="${C.accent}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${C.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="900" height="900" fill="url(#warmbg)"/>
  <rect width="900" height="900" fill="url(#warmlamp)"/>
  <g opacity="0.4">
    <rect x="80" y="90" width="330" height="420" rx="10" fill="${C.text}"/>
    ${Array.from({ length: 5 }, (_, i) => `<line x1="110" y1="${160 + i * 24}" x2="380" y2="${160 + i * 24}" stroke="${C.bg}" stroke-width="3"/>`).join("")}
    <circle cx="180" cy="184" r="10" fill="${C.bg}"/>
    <circle cx="240" cy="208" r="10" fill="${C.bg}"/>
    <circle cx="310" cy="184" r="10" fill="${C.bg}"/>
    <circle cx="220" cy="256" r="10" fill="${C.bg}"/>
    <circle cx="300" cy="232" r="10" fill="${C.bg}"/>
    <circle cx="160" cy="304" r="10" fill="${C.bg}"/>
    <circle cx="330" cy="280" r="10" fill="${C.bg}"/>
  </g>
  <ellipse cx="470" cy="900" rx="420" ry="160" fill="${C.bgDeep}" opacity="0.7"/>
  <path d="M300 900 Q300 520 480 520 Q660 520 660 900 Z" fill="${C.surface2}"/>
  <circle cx="480" cy="430" r="110" fill="${C.skin}"/>
  <path d="M370 415 Q375 300 480 296 Q585 300 590 415 Q545 350 480 356 Q415 350 370 415 Z" fill="${C.hair}"/>
  <path d="M430 445 Q445 460 462 448" stroke="${C.hair}" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M510 448 Q524 458 538 446" stroke="${C.hair}" stroke-width="7" fill="none" stroke-linecap="round"/>
  <ellipse cx="480" cy="510" rx="26" ry="16" fill="${C.hair}" opacity="0.85"/>
  <path d="M640 560 Q740 600 800 560" fill="none" stroke="${C.skin}" stroke-width="30" stroke-linecap="round"/>
  <path d="M340 640 Q300 720 320 820" fill="none" stroke="${C.skin}" stroke-width="28" stroke-linecap="round"/>
  <circle cx="480" cy="620" r="12" fill="${C.accent}" opacity="0.8"/>
</svg>`;

const plan = [
  { file: "public/images/singer-practicing-hero.png", svg: hero },
  { file: "public/images/phone-practice-corner.png", svg: phone },
  { file: "public/images/singer-low-note.png", svg: lownote },
  { file: "public/images/quiet-room-warmup.png", svg: warmup },
];

await mkdir("public/images", { recursive: true });
for (const { file, svg } of plan) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(file);
  console.log("wrote", file);
}
