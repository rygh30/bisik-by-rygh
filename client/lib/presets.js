// client/lib/presets.js
// Single-source preset loader from assets/caption-presets.json, swatches, and legacy migrations

const fs = require("fs");
const path = require("path");

const LEGACY_STYLE_MAP = {
  "bisik_Netflix_Cinema.mogrt": "bisik_clean-cut.mogrt",
  "bisik_Cinema_Subtitle.mogrt": "bisik_clean-cut.mogrt",
  "bisik_Minimal_Fade.mogrt": "bisik_soft-fade.mogrt",
  "bisik_Spring_Rise.mogrt": "bisik_spring-rise.mogrt",
  "bisik_Blur_Pop.mogrt": "bisik_blur-focus.mogrt",
  "bisik_Karaoke_Pill.mogrt": "bisik_karaoke-fill.mogrt",
  "bisik_Marker_Highlight.mogrt": "bisik_underline-sweep.mogrt",
  "bisik_Box_Tape.mogrt": "bisik_highlight-box.mogrt",
  "bisik_Bento_Card.mogrt": "bisik_box-wipe.mogrt",
  "bisik_Stomp_Impact.mogrt": "bisik_pop-bounce.mogrt",
  "bisik_Cyber_Glitch.mogrt": "bisik_soft-glitch.mogrt",
  "bisik_Archival_Type.mogrt": "bisik_typewriter.mogrt",
  "bisik_Editorial_Serif.mogrt": "bisik_clean-cut.mogrt",
  "bisik_Cinema_Broadcast.mogrt": "bisik_clean-cut.mogrt",
  "bisik_Cut_Accent.mogrt": "bisik_clean-cut.mogrt",
  "bisik_Neon_Glow.mogrt": "bisik_active-highlight.mogrt"
};

function migrateStyleName(styleName) {
  if (!styleName) return "bisik_clean-cut.mogrt";
  if (LEGACY_STYLE_MAP[styleName]) return LEGACY_STYLE_MAP[styleName];
  return styleName;
}

const LEGACY_FONT_MAP = {
  "PlayfairDisplay-Bold": "Georgia-Bold",
  "Cinzel-Bold": "TimesNewRomanPS-BoldMT"
};

function migrateFontName(fontName) {
  if (!fontName) return fontName;
  return LEGACY_FONT_MAP[fontName] || fontName;
}

/**
 * Normalize legacy numeric pixel Y coordinates ("880", "540", etc.) or strings
 * into the canonical posPreset dropdown values ("bottom", "center", "top").
 */
function normalizePosPreset(val) {
  if (!val) return "bottom";
  const lower = String(val).trim().toLowerCase();
  if (lower === "bottom" || lower === "center" || lower === "top") {
    return lower;
  }
  const num = parseFloat(lower);
  if (!isNaN(num)) {
    if (num < 380) return "top";
    if (num <= 700) return "center";
    return "bottom";
  }
  return "bottom";
}

const SPECTRUM_SWATCHES = [
  { name: "Lime", fullName: "Acid Lime", hex: "#9dff00", rgb: [0.616, 1.0, 0.0] },
  { name: "Coral", fullName: "Coral Red", hex: "#ff5252", rgb: [1.0, 0.322, 0.322] },
  { name: "Gold", fullName: "Bisik Gold", hex: "#ffc400", rgb: [1.0, 0.769, 0.0] },
  { name: "Cyan", fullName: "Electric Cyan", hex: "#00e5ff", rgb: [0.0, 0.898, 1.0] },
  { name: "Vox", fullName: "Vox Yellow", hex: "#ffe600", rgb: [1.0, 0.902, 0.0] },
  { name: "Amber", fullName: "Cinema Amber", hex: "#ff9100", rgb: [1.0, 0.569, 0.0] },
  { name: "Azure", fullName: "Ice Blue", hex: "#40c4ff", rgb: [0.251, 0.769, 1.0] },
  { name: "White", fullName: "Pure White", hex: "#ffffff", rgb: [1.0, 1.0, 1.0] }
];

// UI-only preview metadata separated from assets/caption-presets.json schema
const STYLE_UI_META = {
  "clean-cut": { previewParts: ["“I know what we have to do now.”"], previewHtml: "“I know what we have to do now.”", favorite: true },
  "soft-fade": { previewParts: ["quiet ", { accent: "cinematic" }, " voice"], previewHtml: 'quiet <span class="aw">cinematic</span> voice', favorite: true },
  "rise-fade": { previewParts: ["smooth ", { accent: "rising" }, " voice"], previewHtml: 'smooth <span class="aw">rising</span> voice', favorite: false },
  "blur-focus": { previewParts: ["from blur to ", { accent: "sharp" }], previewHtml: 'from blur to <span class="aw">sharp</span>', favorite: false },
  "slow-drift": { previewParts: ["gentle ", { accent: "panoramic" }, " scale"], previewHtml: 'gentle <span class="aw">panoramic</span> scale', favorite: false },
  "tracking-settle": { previewParts: ["modern ", { accent: "spaced" }, " letters"], previewHtml: 'modern <span class="aw">spaced</span> letters', favorite: false },
  "word-reveal": { previewParts: ["words appear ", { accent: "as spoken" }], previewHtml: 'words appear <span class="aw">as spoken</span>', favorite: true },
  "karaoke-fill": { previewParts: ["edit faster in ", { accent: "Premiere" }], previewHtml: 'edit faster in <span class="aw">Premiere</span>', favorite: true },
  "active-highlight": { previewParts: ["spoken words ", { accent: "stand out" }], previewHtml: 'spoken words <span class="aw">stand out</span>', favorite: true },
  "highlight-box": { previewParts: ["follow the ", { accent: "active" }, " box"], previewHtml: 'follow the <span class="aw">active</span> box', favorite: true },
  "underline-sweep": { previewParts: ["clean ", { accent: "underlined" }, " words"], previewHtml: 'clean <span class="aw">underlined</span> words', favorite: false },
  "scale-focus": { previewParts: ["focus on the ", { accent: "active" }, " word"], previewHtml: 'focus on the <span class="aw">active</span> word', favorite: false },
  "pop-bounce": { previewParts: ["high energy ", { accent: "punchy" }, " pop"], previewHtml: 'high energy <span class="aw">punchy</span> pop', favorite: true },
  "spring-rise": { previewParts: ["elastic ", { accent: "spring" }, " bounce"], previewHtml: 'elastic <span class="aw">spring</span> bounce', favorite: true },
  "typewriter": { previewParts: ["DOCUMENT: ", { accent: "CLASSIFIED|" }], previewHtml: 'DOCUMENT: <span class="aw">CLASSIFIED|</span>', favorite: false },
  "mask-slide": { previewParts: ["lines slide ", { accent: "from bottom" }], previewHtml: 'lines slide <span class="aw">from bottom</span>', favorite: false },
  "wave-in": { previewParts: ["gentle ", { accent: "flowing" }, " ripple"], previewHtml: 'gentle <span class="aw">flowing</span> ripple', favorite: false },
  "soft-glitch": { previewParts: ["subtle ", { accent: "RGB split" }, " glitch"], previewHtml: 'subtle <span class="aw">RGB split</span> glitch', favorite: false },
  "box-wipe": { previewParts: [{ accent: "translucent" }, " contrast box"], previewHtml: '<span class="aw">translucent</span> contrast box', favorite: false },
  "line-roll": { previewParts: ["seamless ", { accent: "rolling" }, " lines"], previewHtml: 'seamless <span class="aw">rolling</span> lines', favorite: false },
  "keyword-accent": { previewParts: ["special words ", { accent: "accented" }], previewHtml: 'special words <span class="aw">accented</span>', favorite: false }
};

const FALLBACK_PRESET_DEFS = [
  { id: "clean-cut", name: "Clean Cut", group: "calm", description: "Tanpa animasi. Muncul dan hilang langsung, gaya caption film.", heavy: false, requiresWordTiming: false, isDefault: true },
  { id: "soft-fade", name: "Soft Fade", group: "calm", description: "Fade in dan fade out halus.", heavy: false, requiresWordTiming: false },
  { id: "rise-fade", name: "Rise & Fade", group: "calm", description: "Naik sedikit sambil fade in.", heavy: false, requiresWordTiming: false },
  { id: "blur-focus", name: "Blur Focus", group: "calm", description: "Dari blur ke tajam sambil fade in.", heavy: true, requiresWordTiming: false },
  { id: "slow-drift", name: "Slow Drift", group: "calm", description: "Zoom sangat pelan sepanjang durasi caption.", heavy: false, requiresWordTiming: false },
  { id: "tracking-settle", name: "Tracking Settle", group: "calm", description: "Jarak antar huruf melebar lalu merapat ke normal.", heavy: false, requiresWordTiming: false },
  { id: "word-reveal", name: "Word Reveal", group: "word", description: "Kata muncul satu per satu sesuai ucapan.", heavy: false, requiresWordTiming: true },
  { id: "karaoke-fill", name: "Karaoke Fill", group: "word", description: "Warna mengisi dari kiri ke kanan mengikuti kata aktif.", heavy: false, requiresWordTiming: true },
  { id: "active-highlight", name: "Active Highlight", group: "word", description: "Kata aktif putih penuh, kata lain redup.", heavy: false, requiresWordTiming: true },
  { id: "highlight-box", name: "Highlight Box", group: "word", description: "Kotak berwarna bergeser di belakang kata aktif.", heavy: false, requiresWordTiming: true },
  { id: "underline-sweep", name: "Underline Sweep", group: "word", description: "Garis bawah menyapu mengikuti kata aktif.", heavy: false, requiresWordTiming: true },
  { id: "scale-focus", name: "Scale Focus", group: "word", description: "Kata aktif membesar 110%, kata lain redup.", heavy: false, requiresWordTiming: true },
  { id: "pop-bounce", name: "Pop Bounce", group: "dynamic", description: "Tiap kata muncul dengan overshoot kecil.", heavy: false, requiresWordTiming: true },
  { id: "spring-rise", name: "Spring Rise", group: "dynamic", description: "Animasi pegas elastis memantul naik secara dinamis.", heavy: false, requiresWordTiming: false },
  { id: "typewriter", name: "Typewriter", group: "dynamic", description: "Huruf muncul berurutan, kursor opsional.", heavy: false, requiresWordTiming: false },
  { id: "mask-slide", name: "Mask Slide", group: "dynamic", description: "Teks terungkap dari bawah lewat mask per baris.", heavy: false, requiresWordTiming: false },
  { id: "wave-in", name: "Wave In", group: "dynamic", description: "Huruf naik-turun ringan seperti gelombang saat masuk.", heavy: false, requiresWordTiming: false },
  { id: "soft-glitch", name: "Soft Glitch", group: "dynamic", description: "RGB split singkat di awal, lalu stabil.", heavy: true, requiresWordTiming: false },
  { id: "box-wipe", name: "Box Wipe", group: "style", description: "Kotak semi-transparan melebar dulu, lalu teks muncul.", heavy: true, requiresWordTiming: false },
  { id: "line-roll", name: "Line Roll", group: "style", description: "Baris lama naik keluar, baris baru masuk dari bawah.", heavy: false, requiresWordTiming: false },
  { id: "keyword-accent", name: "Keyword Accent", group: "style", description: "Angka, nama, atau kata kunci otomatis berwarna aksen dengan pulse kecil.", heavy: false, requiresWordTiming: true }
];

function loadPresetsSchema() {
  const candidates = [
    path.join(__dirname, "..", "..", "assets", "caption-presets.json"),
    path.join(process.cwd(), "assets", "caption-presets.json")
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
        if (parsed && Array.isArray(parsed.presets) && parsed.presets.length > 0) {
          return parsed;
        }
      }
    } catch (_) { }
  }
  return { schemaVersion: "1.0.0", presets: FALLBACK_PRESET_DEFS };
}

const PRESET_SCHEMA = loadPresetsSchema();

const BISIK_ANIMATION_STYLES = PRESET_SCHEMA.presets.map((p) => {
  const ui = STYLE_UI_META[p.id] || {};
  return {
    id: p.id,
    mogrt: `bisik_${p.id}.mogrt`,
    name: p.name,
    title: p.name,
    category: p.group || "calm",
    cssClass: `anim-${p.id}`,
    previewParts: ui.previewParts || [p.name],
    previewHtml: ui.previewHtml || p.name,
    description: p.description || "",
    heavy: Boolean(p.heavy),
    requiresWordTiming: Boolean(p.requiresWordTiming),
    isDefault: Boolean(p.isDefault),
    favorite: Boolean(ui.favorite)
  };
});

const DEFAULT_PRESETS = [
  {
    name: "Clean Cut • Pure White",
    style: "bisik_clean-cut.mogrt",
    font: "Inter-Medium",
    wordsPerClip: 4,
    highlightMode: "off",
    highlightColor: "#FFFFFF",
    posY: "bottom",
    scale: 100,
    dualLine: false
  },
  {
    name: "Soft Fade • Electric Cyan",
    style: "bisik_soft-fade.mogrt",
    font: "Roboto-Medium",
    wordsPerClip: 3,
    highlightMode: "active",
    highlightColor: "#00E5FF",
    posY: "bottom",
    scale: 100,
    dualLine: false
  },
  {
    name: "Word Reveal • Bisik Gold",
    style: "bisik_word-reveal.mogrt",
    font: "Inter-Medium",
    wordsPerClip: 3,
    highlightMode: "active",
    highlightColor: "#FFC400",
    posY: "bottom",
    scale: 100,
    dualLine: false
  },
  {
    name: "Pop Bounce • Acid Lime",
    style: "bisik_pop-bounce.mogrt",
    font: "Inter-Medium",
    wordsPerClip: 4,
    highlightMode: "both",
    highlightColor: "#9DFF00",
    posY: "bottom",
    scale: 100,
    dualLine: true
  }
];

module.exports = {
  LEGACY_STYLE_MAP,
  migrateStyleName,
  LEGACY_FONT_MAP,
  migrateFontName,
  normalizePosPreset,
  SPECTRUM_SWATCHES,
  STYLE_UI_META,
  PRESET_SCHEMA,
  BISIK_ANIMATION_STYLES,
  DEFAULT_PRESETS
};
