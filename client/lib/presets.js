// client/lib/presets.js
// Schema-driven animation styles, swatches, legacy migration, and default presets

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

const BISIK_ANIMATION_STYLES = [
  // 1. CALM (6 Presets)
  {
    id: "clean-cut",
    mogrt: "bisik_clean-cut.mogrt",
    name: "Clean Cut",
    title: "Clean Cut",
    category: "calm",
    cssClass: "anim-clean-cut",
    previewHtml: '“I know what we have to do now.”',
    description: "Tanpa animasi. Muncul dan hilang langsung, gaya caption film.",
    heavy: false,
    requiresWordTiming: false,
    isDefault: true,
    favorite: true
  },
  {
    id: "soft-fade",
    mogrt: "bisik_soft-fade.mogrt",
    name: "Soft Fade",
    title: "Soft Fade",
    category: "calm",
    cssClass: "anim-soft-fade",
    previewHtml: 'quiet <span class="aw">cinematic</span> voice',
    description: "Fade in dan fade out halus.",
    heavy: false,
    requiresWordTiming: false,
    favorite: true
  },
  {
    id: "rise-fade",
    mogrt: "bisik_rise-fade.mogrt",
    name: "Rise & Fade",
    title: "Rise & Fade",
    category: "calm",
    cssClass: "anim-rise-fade",
    previewHtml: 'smooth <span class="aw">rising</span> voice',
    description: "Naik sedikit sambil fade in.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "blur-focus",
    mogrt: "bisik_blur-focus.mogrt",
    name: "Blur Focus",
    title: "Blur Focus",
    category: "calm",
    cssClass: "anim-blur-focus",
    previewHtml: 'from blur to <span class="aw">sharp</span>',
    description: "Dari blur ke tajam sambil fade in (Heavy di 4K).",
    heavy: true,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "slow-drift",
    mogrt: "bisik_slow-drift.mogrt",
    name: "Slow Drift",
    title: "Slow Drift",
    category: "calm",
    cssClass: "anim-slow-drift",
    previewHtml: 'gentle <span class="aw">panoramic</span> scale',
    description: "Zoom sangat pelan sepanjang durasi caption.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "tracking-settle",
    mogrt: "bisik_tracking-settle.mogrt",
    name: "Tracking Settle",
    title: "Tracking Settle",
    category: "calm",
    cssClass: "anim-tracking-settle",
    previewHtml: 'modern <span class="aw">spaced</span> letters',
    description: "Jarak antar huruf melebar lalu merapat ke normal.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },

  // 2. WORD (6 Presets)
  {
    id: "word-reveal",
    mogrt: "bisik_word-reveal.mogrt",
    name: "Word Reveal",
    title: "Word Reveal",
    category: "word",
    cssClass: "anim-word-reveal",
    previewHtml: 'words appear <span class="aw">as spoken</span>',
    description: "Kata muncul satu per satu sesuai ucapan.",
    heavy: false,
    requiresWordTiming: true,
    favorite: true
  },
  {
    id: "karaoke-fill",
    mogrt: "bisik_karaoke-fill.mogrt",
    name: "Karaoke Fill",
    title: "Karaoke Fill",
    category: "word",
    cssClass: "anim-karaoke-fill",
    previewHtml: 'edit faster in <span class="aw">Premiere</span>',
    description: "Warna mengisi dari kiri ke kanan mengikuti kata aktif.",
    heavy: false,
    requiresWordTiming: true,
    favorite: true
  },
  {
    id: "active-highlight",
    mogrt: "bisik_active-highlight.mogrt",
    name: "Active Highlight",
    title: "Active Highlight",
    category: "word",
    cssClass: "anim-active-highlight",
    previewHtml: 'spoken words <span class="aw">stand out</span>',
    description: "Kata aktif putih penuh, kata lain redup.",
    heavy: false,
    requiresWordTiming: true,
    favorite: true
  },
  {
    id: "highlight-box",
    mogrt: "bisik_highlight-box.mogrt",
    name: "Highlight Box",
    title: "Highlight Box",
    category: "word",
    cssClass: "anim-highlight-box",
    previewHtml: 'follow the <span class="aw">active</span> box',
    description: "Kotak berwarna bergeser di belakang kata aktif.",
    heavy: false,
    requiresWordTiming: true,
    favorite: true
  },
  {
    id: "underline-sweep",
    mogrt: "bisik_underline-sweep.mogrt",
    name: "Underline Sweep",
    title: "Underline Sweep",
    category: "word",
    cssClass: "anim-underline-sweep",
    previewHtml: 'clean <span class="aw">underlined</span> words',
    description: "Garis bawah menyapu mengikuti kata aktif.",
    heavy: false,
    requiresWordTiming: true,
    favorite: false
  },
  {
    id: "scale-focus",
    mogrt: "bisik_scale-focus.mogrt",
    name: "Scale Focus",
    title: "Scale Focus",
    category: "word",
    cssClass: "anim-scale-focus",
    previewHtml: 'focus on the <span class="aw">active</span> word',
    description: "Kata aktif membesar 110%, kata lain redup.",
    heavy: false,
    requiresWordTiming: true,
    favorite: false
  },

  // 3. DYNAMIC (6 Presets)
  {
    id: "pop-bounce",
    mogrt: "bisik_pop-bounce.mogrt",
    name: "Pop Bounce",
    title: "Pop Bounce",
    category: "dynamic",
    cssClass: "anim-pop-bounce",
    previewHtml: 'high energy <span class="aw">punchy</span> pop',
    description: "Tiap kata muncul dengan overshoot kecil.",
    heavy: false,
    requiresWordTiming: true,
    favorite: true
  },
  {
    id: "spring-rise",
    mogrt: "bisik_spring-rise.mogrt",
    name: "Spring Rise",
    title: "Spring Rise",
    category: "dynamic",
    cssClass: "anim-spring-rise",
    previewHtml: 'elastic <span class="aw">spring</span> bounce',
    description: "Animasi pegas elastis memantul naik secara dinamis.",
    heavy: false,
    requiresWordTiming: false,
    favorite: true
  },
  {
    id: "typewriter",
    mogrt: "bisik_typewriter.mogrt",
    name: "Typewriter",
    title: "Typewriter",
    category: "dynamic",
    cssClass: "anim-typewriter",
    previewHtml: 'DOCUMENT: <span class="aw">CLASSIFIED|</span>',
    description: "Huruf muncul berurutan, kursor opsional.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "mask-slide",
    mogrt: "bisik_mask-slide.mogrt",
    name: "Mask Slide",
    title: "Mask Slide",
    category: "dynamic",
    cssClass: "anim-mask-slide",
    previewHtml: 'lines slide <span class="aw">from bottom</span>',
    description: "Teks terungkap dari bawah lewat mask per baris.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "wave-in",
    mogrt: "bisik_wave-in.mogrt",
    name: "Wave In",
    title: "Wave In",
    category: "dynamic",
    cssClass: "anim-wave-in",
    previewHtml: 'gentle <span class="aw">flowing</span> ripple',
    description: "Huruf naik-turun ringan seperti gelombang saat masuk.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "soft-glitch",
    mogrt: "bisik_soft-glitch.mogrt",
    name: "Soft Glitch",
    title: "Soft Glitch",
    category: "dynamic",
    cssClass: "anim-soft-glitch",
    previewHtml: 'subtle <span class="aw">RGB split</span> glitch',
    description: "RGB split singkat di awal, lalu stabil (Heavy di 4K).",
    heavy: true,
    requiresWordTiming: false,
    favorite: false
  },

  // 4. STYLE (3 Presets)
  {
    id: "box-wipe",
    mogrt: "bisik_box-wipe.mogrt",
    name: "Box Wipe",
    title: "Box Wipe",
    category: "style",
    cssClass: "anim-box-wipe",
    previewHtml: '<span class="aw">translucent</span> contrast box',
    description: "Kotak semi-transparan melebar dulu, lalu teks muncul (Heavy).",
    heavy: true,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "line-roll",
    mogrt: "bisik_line-roll.mogrt",
    name: "Line Roll",
    title: "Line Roll",
    category: "style",
    cssClass: "anim-line-roll",
    previewHtml: 'seamless <span class="aw">rolling</span> lines',
    description: "Baris lama naik keluar, baris baru masuk dari bawah.",
    heavy: false,
    requiresWordTiming: false,
    favorite: false
  },
  {
    id: "keyword-accent",
    mogrt: "bisik_keyword-accent.mogrt",
    name: "Keyword Accent",
    title: "Keyword Accent",
    category: "style",
    cssClass: "anim-keyword-accent",
    previewHtml: 'special words <span class="aw">accented</span>',
    description: "Angka, nama, atau kata kunci otomatis berwarna aksen.",
    heavy: false,
    requiresWordTiming: true,
    favorite: false
  }
];

const DEFAULT_PRESETS = [
  {
    name: "Clean Cut • Natural White",
    style: "bisik_clean-cut.mogrt",
    font: "Inter-Medium",
    wordsPerClip: 4,
    highlightMode: "off",
    highlightColor: "#FFD60A",
    posY: "bottom",
    scale: 100,
    dualLine: false
  },
  {
    name: "Soft Fade • Cerulean",
    style: "bisik_soft-fade.mogrt",
    font: "Roboto-Medium",
    wordsPerClip: 3,
    highlightMode: "active",
    highlightColor: "#0070D2",
    posY: "bottom",
    scale: 100,
    dualLine: false
  },
  {
    name: "Word Reveal • Amber Gold",
    style: "bisik_word-reveal.mogrt",
    font: "Inter-Medium",
    wordsPerClip: 3,
    highlightMode: "active",
    highlightColor: "#FFD60A",
    posY: "bottom",
    scale: 100,
    dualLine: false
  },
  {
    name: "Pop Bounce • Pure Green",
    style: "bisik_pop-bounce.mogrt",
    font: "Inter-Medium",
    wordsPerClip: 4,
    highlightMode: "both",
    highlightColor: "#00C828",
    posY: "bottom",
    scale: 100,
    dualLine: true
  }
];

module.exports = {
  LEGACY_STYLE_MAP,
  migrateStyleName,
  normalizePosPreset,
  SPECTRUM_SWATCHES,
  BISIK_ANIMATION_STYLES,
  DEFAULT_PRESETS
};
