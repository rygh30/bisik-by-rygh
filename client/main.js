// client/main.js
// bisik by rygh — Clean Golden Ratio Studio Orchestrator (v1.2.0)

const csInterface = typeof CSInterface !== "undefined" ? new CSInterface() : null;
const fs = require("fs");
const path = require("path");
const os = require("os");

const bisikClientRoot = (typeof __dirname !== "undefined" && fs.existsSync(path.join(__dirname, "lib", "presets.js")))
  ? __dirname
  : path.join((csInterface && csInterface.getSystemPath) ? csInterface.getSystemPath(SystemPath.EXTENSION) : process.cwd(), "client");

const {
  LEGACY_STYLE_MAP,
  migrateStyleName,
  LEGACY_FONT_MAP,
  migrateFontName,
  normalizePosPreset,
  SPECTRUM_SWATCHES,
  BISIK_ANIMATION_STYLES,
  DEFAULT_PRESETS
} = require(path.join(bisikClientRoot, "lib", "presets.js"));

const {
  ADOBE_TICKS_PER_SECOND,
  MIN_CLIP_DURATION_SEC,
  formatTime,
  formatSrtTime,
  parseSrtTime,
  secondsToTimecode,
  timecodeToSeconds,
  secondsToQuantizedTicks,
  ticksToSeconds,
  hexToNormalizedFloatRgb,
  autoDetectKeyword,
  readWavDurationSec,
  mapMasterToTimeline,
  splitWordAtSpaces,
  reconstructFullWords,
  filterFillerWords,
  INDONESIAN_REDUPLICATION_WHITELIST,
  validateTranscriptWords,
  findActiveWordIndex,
  measureWordInputWidth,
  buildWordChunks,
  analyzeTranscriptQC,
  computeCaptionClipRange
} = require(path.join(bisikClientRoot, "lib", "transcript.js"));

const {
  getExecutableName,
  getSystemEnvPath,
  resolveExecutable,
  getSafeTempRoot,
  cleanupDirectorySafe,
  cleanOldTempDirectories,
  terminateProcess,
  createJob,
  cancelJob,
  buildChildEnv,
  probeWhisperCapabilities,
  resetWhisperCapabilityCache,
  MIN_VALID_MODEL_BYTES,
  findAvailableWhisperModel,
  findAvailableVadModel,
  runAsyncProcess
} = require(path.join(bisikClientRoot, "lib", "whisper.js"));

const {
  getUserDataDir,
  writeJsonAtomic,
  readJsonSafe: readJsonSafeBase
} = require(path.join(bisikClientRoot, "services", "storage.js"));

const {
  jsxStringLiteral,
  writePayloadFile,
  evalJSXWithBridge,
  renderCaptionBatches
} = require(path.join(bisikClientRoot, "services", "premiereBridge.js"));

const {
  runTranscriptionPipeline
} = require(path.join(bisikClientRoot, "services", "transcribePipeline.js"));

const {
  hsvToRgb,
  rgbToHsv,
  rgbToHex,
  hexToRgb,
  createColorPicker
} = require(path.join(bisikClientRoot, "ui", "colorPicker.js"));

const {
  MAX_RECENT_FONTS,
  DEFAULT_RECENT_FONTS,
  createFontPicker
} = require(path.join(bisikClientRoot, "ui", "fontPicker.js"));

const { createStyleGallery } = require(path.join(bisikClientRoot, "ui", "styleGallery.js"));
const { createWordEditor } = require(path.join(bisikClientRoot, "ui", "wordEditor.js"));

const userDataDir = getUserDataDir(csInterface);
const PRESET_FILE = path.join(userDataDir, "presets.json");
const SETTINGS_FILE = path.join(userDataDir, "settings.json");
const FONT_CACHE_FILE = path.join(userDataDir, "font-cache.json");

const LEGACY_DOT_PRESET = path.join(os.homedir(), ".bisik-by-rygh-presets.json");
const LEGACY_DOT_SETTINGS = path.join(os.homedir(), ".bisik-by-rygh-settings.json");

const getEl = (id) => (typeof document !== "undefined" && document.getElementById ? document.getElementById(id) : null);
const queryEl = (sel) => (typeof document !== "undefined" && document.querySelector ? document.querySelector(sel) : null);

function formatHumanError(err) {
  const str = String(err?.message || err || "").trim();
  if (!str) return "An unexpected error occurred.";
  if (str.includes("No active sequence") || str.includes("No sequence")) {
    return "No active timeline sequence. Open a sequence in Premiere Pro.";
  }
  if (/spawn\s+.*whisper/i.test(str)) {
    return "Whisper CLI executable not found. Run 2_Setup_AI_Engine.command or verify PATH.";
  }
  if (/spawn\s+.*ffmpeg/i.test(str)) {
    return "FFmpeg executable not found. Run 2_Setup_AI_Engine.command or verify PATH.";
  }
  if (str.includes("ENOENT")) {
    return "Required media, temp, or model file not found on disk (offline or moved).";
  }
  if (str.includes("ffmpeg") || str.includes("FFmpeg")) {
    return "FFmpeg conversion failed. Check that FFmpeg is installed and media is accessible.";
  }
  if (str.includes("whisper")) {
    return "Whisper engine executable not found. Verify whisper-cli installation in PATH.";
  }
  if (str.includes("SIGKILL") || str.includes("cancelled")) {
    return "Process was cancelled by user.";
  }
  if (str.includes("Missing MOGRT") || str.includes("assets/")) {
    return "Missing MOGRT template in extension assets folder.";
  }
  if (str.includes("tracks") || str.includes("audio track")) {
    return "Unable to access audio tracks on current sequence.";
  }
  if (str.includes("Target track already contains")) {
    return "Target track already contains non-caption clips in this time range. Select an empty video track.";
  }
  if (str.includes("ExtendScript") || str.includes("EvalScript error") || str.includes("Premiere Pro")) {
    const firstLine = str.split("\n")[0].trim();
    return firstLine.length > 85 ? firstLine.slice(0, 82) + "..." : firstLine;
  }
  if (str.includes("JSON") || str.includes("SyntaxError")) {
    const firstLine = str.split("\n")[0].trim();
    return "Invalid data format encountered: " + (firstLine.length > 60 ? firstLine.slice(0, 57) + "..." : firstLine);
  }
  const firstLine = str.split("\n")[0].trim();
  return firstLine.length > 75 ? firstLine.slice(0, 72) + "..." : firstLine;
}

const statusBar = getEl("statusBar");
const audioSelect = getEl("audioTrackSelect");
const videoSelect = getEl("videoTrackSelect");
const btnRender = getEl("btnRender");
const playheadBadge = getEl("playheadBadge");
const presetSelect = getEl("presetSelect");

function setStatus(msg, type = "info") {
  if (!statusBar) return;
  statusBar.className = "status-bar";
  if (type === "error") {
    statusBar.classList.add("status-error");
    statusBar.textContent = "✕ " + formatHumanError(msg);
  } else if (type === "success") {
    statusBar.classList.add("status-success");
    statusBar.textContent = "✓ " + msg;
  } else if (type === "warning") {
    statusBar.classList.add("status-warning");
    statusBar.textContent = "⚠ " + msg;
  } else {
    statusBar.classList.add("status-info");
    statusBar.textContent = "• " + msg;
  }
}

function readJsonSafe(file, defaultValue = null) {
  return readJsonSafeBase(file, defaultValue, (warnMsg) => setStatus(warnMsg, "warning"));
}

function evalJSX(script, timeoutMs = 30000) {
  return evalJSXWithBridge(csInterface, script, timeoutMs);
}

// ============================================================================
// ADOBE SPECTRUM THEME SYNCHRONIZATION (4 BRIGHTNESS LEVELS)
// ============================================================================
function syncThemeWithHost() {
  try {
    const hostEnv = csInterface?.getHostEnvironment();
    if (!hostEnv || !hostEnv.appSkinInfo) return;
    const skin = hostEnv.appSkinInfo;
    const bgRgb = skin.panelBackgroundColor.color;
    const brightness = Math.round((bgRgb.red + bgRgb.green + bgRgb.blue) / 3);
    const root = typeof document !== "undefined" ? document.documentElement : null;
    if (!root) return;

    if (brightness < 45) {
      root.style.setProperty("--bg", "#181818");
      root.style.setProperty("--card", "#222222");
      root.style.setProperty("--surface", "#161616");
      root.style.setProperty("--border", "#333333");
      root.style.setProperty("--text", "#E6E6E6");
      root.style.setProperty("--muted", "#888888");
    } else if (brightness < 120) {
      root.style.setProperty("--bg", "#202020");
      root.style.setProperty("--card", "#2B2B2B");
      root.style.setProperty("--surface", "#1B1B1B");
      root.style.setProperty("--border", "#3E3E3E");
      root.style.setProperty("--text", "#ECECEC");
      root.style.setProperty("--muted", "#9E9E9E");
    } else if (brightness < 195) {
      root.style.setProperty("--bg", "#C8C8C8");
      root.style.setProperty("--card", "#D6D6D6");
      root.style.setProperty("--surface", "#BFBFBF");
      root.style.setProperty("--border", "#AAAAAA");
      root.style.setProperty("--text", "#222222");
      root.style.setProperty("--muted", "#555555");
    } else {
      root.style.setProperty("--bg", "#F2F2F2");
      root.style.setProperty("--card", "#FFFFFF");
      root.style.setProperty("--surface", "#E5E5E5");
      root.style.setProperty("--border", "#D4D4D4");
      root.style.setProperty("--text", "#1A1A1A");
      root.style.setProperty("--muted", "#6E6E6E");
    }
  } catch (e) { }
}

if (csInterface && typeof CSInterface !== "undefined") {
  csInterface.addEventListener(CSInterface.THEME_COLOR_CHANGED_EVENT, syncThemeWithHost);
}

const state = {
  words: [],
  presets: [],
  selectedHex: "#FFC400",
  fontColorHex: "#FFFFFF",
  boxColorHex: "#F43F5E",
  colorTarget: "box",
  lastActiveIndex: -1,
  caseMode: 0,
  isPortrait: false,
  loadedSequenceId: null,
  loadedSequenceName: null
};

// Wire UI Modules
const fontPicker = createFontPicker({
  getEl,
  readJsonSafe,
  writeJsonAtomic,
  settingsFile: SETTINGS_FILE,
  fontCacheFile: FONT_CACHE_FILE,
  saveAppSettings: () => saveAppSettings(),
  setStatus
});

const colorPicker = createColorPicker({
  state,
  getEl,
  swatches: SPECTRUM_SWATCHES,
  saveAppSettings: () => saveAppSettings(),
  setStatus
});

const styleGallery = createStyleGallery({
  getEl,
  styles: BISIK_ANIMATION_STYLES,
  saveAppSettings: () => saveAppSettings()
});

const wordEditor = createWordEditor({
  state,
  getEl,
  evalJSX,
  setStatus,
  saveAppSettings: () => saveAppSettings()
});

// ============================================================================
// PRESETS & SETTINGS PERSISTENCE
// ============================================================================
function syncTextScale(val, source) {
  const parsed = parseInt(val, 10);
  const num = isNaN(parsed) ? 100 : Math.max(40, Math.min(200, parsed));
  const numberInput = getEl("textScale");
  const sliderInput = getEl("textScaleSlider");
  const badge = getEl("textScaleBadge");
  if (source !== "number" && numberInput && parseInt(numberInput.value, 10) !== num) numberInput.value = num;
  if (source !== "slider" && sliderInput && parseInt(sliderInput.value, 10) !== num) sliderInput.value = num;
  if (badge) badge.textContent = `${num}%`;

  const gallery = getEl("stylePreviewGallery");
  if (gallery) {
    gallery.querySelectorAll(".preview-caption").forEach((el) => {
      el.style.transform = `scale(${num / 100})`;
      el.style.transformOrigin = "center center";
    });
  }
}

function saveAppSettings() {
  const settings = {
    lang: getEl("langSelect")?.value || "id",
    style: getEl("styleSelect")?.value,
    favorites: BISIK_ANIMATION_STYLES.filter((s) => s.favorite).map((s) => s.id),
    font: getEl("fontSelect")?.value,
    recentFonts: fontPicker.recentFonts,
    fontColor: state.fontColorHex || "#FFFFFF",
    wordsPerClip: getEl("wordsPerClip")?.value,
    highlightMode: getEl("highlightMode")?.value,
    highlightColor: state.selectedHex,
    boxColor: state.boxColorHex || "#F43F5E",
    colorTarget: state.colorTarget || "box",
    posY: normalizePosPreset(getEl("posPreset")?.value),
    scale: getEl("textScale")?.value,
    dualLine: getEl("chkDualLine") ? getEl("chkDualLine").checked : false,
    removeFillers: getEl("chkRemoveFillers") ? getEl("chkRemoveFillers").checked : true,
    removeStutters: getEl("chkRemoveStutters") ? getEl("chkRemoveStutters").checked : false
  };
  try {
    writeJsonAtomic(SETTINGS_FILE, settings);
  } catch (e) { }
}

function loadAppSettings() {
  try {
    let s = readJsonSafe(SETTINGS_FILE, null);
    if (!s && fs.existsSync(LEGACY_DOT_SETTINGS)) {
      s = readJsonSafe(LEGACY_DOT_SETTINGS, null);
    }
    if (s && typeof s === "object") {
      if (Array.isArray(s.recentFonts) && s.recentFonts.length > 0) {
        const stored = s.recentFonts.map((item) => (
          typeof item === "string"
            ? { value: item, family: fontPicker.cleanFontFamily(item), label: fontPicker.cleanFontFamily(item) }
            : item
        )).slice(0, MAX_RECENT_FONTS);
        fontPicker.loadRecentFonts(false);
        if (stored.length > 0) {
          stored.slice().reverse().forEach((it) => fontPicker.recordRecentFont(it.value, it.family, it.label));
        }
      }
      if (Array.isArray(s.favorites)) {
        const favSet = new Set(s.favorites);
        BISIK_ANIMATION_STYLES.forEach((item) => {
          item.favorite = favSet.has(item.id);
        });
      }
      if (s.style) s.style = migrateStyleName(s.style);
      if (s.lang && getEl("langSelect")) getEl("langSelect").value = s.lang;
      if (s.style && getEl("styleSelect")) getEl("styleSelect").value = s.style;
      styleGallery.syncSelectedStyleUI();
      if (s.font && getEl("fontSelect")) {
        let fVal = migrateFontName(s.font);
        if (fontPicker.fontPostScriptMap && fontPicker.fontPostScriptMap[fVal]) {
          fVal = fontPicker.fontPostScriptMap[fVal];
        }
        const fontSelect = getEl("fontSelect");
        let found = false;
        for (let i = 0; i < fontSelect.options.length; i++) {
          const opt = fontSelect.options[i];
          if (opt.value === fVal || opt.dataset?.family === fVal || opt.textContent?.trim() === fVal) {
            found = true;
            fVal = opt.value;
            break;
          }
        }
        if (!found && fVal) {
          const customOpt = document.createElement("option");
          customOpt.value = fVal;
          customOpt.textContent = fontPicker.cleanFontFamily(fVal);
          fontSelect.appendChild(customOpt);
        }
        fontSelect.value = fVal;
        fontPicker.applyFontSelection();
      }
      if (s.fontColor) state.fontColorHex = s.fontColor;
      if (s.wordsPerClip && getEl("wordsPerClip")) getEl("wordsPerClip").value = s.wordsPerClip;
      if (s.highlightMode && getEl("highlightMode")) getEl("highlightMode").value = s.highlightMode;
      if (s.highlightColor) state.selectedHex = s.highlightColor;
      if (s.boxColor) state.boxColorHex = s.boxColor;
      if (s.colorTarget) state.colorTarget = s.colorTarget;
      colorPicker.renderColorPalette();
      if (s.posY && getEl("posPreset")) getEl("posPreset").value = normalizePosPreset(s.posY);
      if (s.scale) syncTextScale(s.scale); else syncTextScale(100);
      if (typeof s.dualLine === "boolean" && getEl("chkDualLine")) getEl("chkDualLine").checked = s.dualLine;
      if (typeof s.removeFillers === "boolean" && getEl("chkRemoveFillers")) getEl("chkRemoveFillers").checked = s.removeFillers;
      if (typeof s.removeStutters === "boolean" && getEl("chkRemoveStutters")) getEl("chkRemoveStutters").checked = s.removeStutters;
      writeJsonAtomic(SETTINGS_FILE, s);
    }
  } catch (e) { }
  colorPicker.renderColorPalette();
}

function renderPresetDropdown() {
  if (!presetSelect) return;
  presetSelect.textContent = "";
  state.presets.forEach((p, idx) => {
    const opt = document.createElement("option");
    opt.value = idx;
    opt.textContent = p.name;
    presetSelect.appendChild(opt);
  });
}

function loadPresets() {
  try {
    let raw = readJsonSafe(PRESET_FILE, null);
    if (!raw && fs.existsSync(LEGACY_DOT_PRESET)) {
      raw = readJsonSafe(LEGACY_DOT_PRESET, null);
    }
    if (Array.isArray(raw) && raw.length > 0) {
      state.presets = raw.map((p) => {
        if (p.style) p.style = migrateStyleName(p.style);
        return p;
      });
      writeJsonAtomic(PRESET_FILE, state.presets);
    } else {
      state.presets = DEFAULT_PRESETS;
      writeJsonAtomic(PRESET_FILE, state.presets);
    }
  } catch (e) {
    state.presets = DEFAULT_PRESETS;
  }
  renderPresetDropdown();
}

function applyPreset(idx) {
  const p = state.presets[idx];
  if (!p) return;
  const styleSel = getEl("styleSelect");
  const fontSel = getEl("fontSelect");
  const wordsInput = getEl("wordsPerClip");
  const modeSel = getEl("highlightMode");
  const posSel = getEl("posPreset");
  const dualCheck = getEl("chkDualLine");

  if (styleSel) styleSel.value = migrateStyleName(p.style);
  if (fontSel && p.font) {
    const fVal = migrateFontName(p.font);
    let found = false;
    for (let i = 0; i < fontSel.options.length; i++) {
      if (fontSel.options[i].value === fVal) {
        found = true;
        break;
      }
    }
    if (!found && fVal) {
      const customOpt = document.createElement("option");
      customOpt.value = fVal;
      customOpt.textContent = fVal;
      fontSel.appendChild(customOpt);
    }
    fontSel.value = fVal;
    fontPicker.applyFontSelection();
  }
  if (p.fontColor) state.fontColorHex = p.fontColor;
  if (p.boxColor) state.boxColorHex = p.boxColor;
  if (wordsInput) wordsInput.value = p.wordsPerClip;
  if (modeSel) modeSel.value = p.highlightMode;
  state.selectedHex = p.highlightColor || "#FFC400";
  if (posSel) posSel.value = normalizePosPreset(p.posY);
  syncTextScale(p.scale || 100);
  if (dualCheck) dualCheck.checked = Boolean(p.dualLine);
  styleGallery.syncSelectedStyleUI();
  colorPicker.renderColorPalette();
  saveAppSettings();
  setStatus(`Preset applied: ${p.name}`, "info");
}

presetSelect?.addEventListener("change", (e) => applyPreset(parseInt(e.target.value, 10)));

getEl("btnSavePreset")?.addEventListener("click", () => {
  const newPreset = {
    name: `Custom ${state.presets.length + 1} (${state.selectedHex})`,
    style: getEl("styleSelect").value,
    font: getEl("fontSelect").value,
    fontColor: state.fontColorHex || "#FFFFFF",
    wordsPerClip: parseInt(getEl("wordsPerClip").value, 10) || 3,
    highlightMode: getEl("highlightMode").value,
    highlightColor: state.selectedHex,
    boxColor: state.boxColorHex || "#F43F5E",
    posY: getEl("posPreset").value,
    scale: parseInt(getEl("textScale").value, 10) || 100,
    dualLine: getEl("chkDualLine").checked
  };
  state.presets.push(newPreset);
  writeJsonAtomic(PRESET_FILE, state.presets);
  renderPresetDropdown();
  presetSelect.value = state.presets.length - 1;
  setStatus(`Saved preset: ${newPreset.name}`, "success");
});

getEl("btnDeletePreset")?.addEventListener("click", () => {
  if (state.presets.length <= 1) return setStatus("Minimum 1 preset required.", "warning");
  const idx = parseInt(presetSelect.value, 10);
  state.presets.splice(idx, 1);
  writeJsonAtomic(PRESET_FILE, state.presets);
  renderPresetDropdown();
  applyPreset(0);
});

// ============================================================================
// LOAD SEQUENCE TRACKS & ADAPTIVE SYNC
// ============================================================================
function setEmptyTrackPlaceholders() {
  if (audioSelect) {
    audioSelect.textContent = "";
    const opt = document.createElement("option");
    opt.value = "";
    opt.disabled = true;
    opt.selected = true;
    opt.textContent = "No active sequence (select timeline & click Refresh)";
    audioSelect.appendChild(opt);
  }
  if (videoSelect) {
    videoSelect.textContent = "";
    const opt = document.createElement("option");
    opt.value = "";
    opt.disabled = true;
    opt.selected = true;
    opt.textContent = "No active sequence";
    videoSelect.appendChild(opt);
  }
}

async function loadTracks(opts = {}) {
  const applyDefaults = opts.applyDefaults === true;
  const quiet = opts.quiet === true;
  const prevAudio = audioSelect ? audioSelect.value : null;
  const prevVideo = videoSelect ? videoSelect.value : null;
  const prevSeqId = state.loadedSequenceId;
  const prevVideoCount = videoSelect ? videoSelect.options.length : 0;

  const raw = await evalJSX("getSequenceTracksInfo()");
  try {
    const data = JSON.parse(raw);
    if (data.error) {
      state.loadedSequenceId = null;
      state.loadedSequenceName = null;
      state.isPortrait = false;
      setEmptyTrackPlaceholders();
      return setStatus(data.error, "error");
    }

    const curSeqId = data.sequenceId || "";
    const curSeqName = data.sequenceName || "";
    const sequenceChanged = Boolean(
      (prevSeqId && curSeqId && prevSeqId !== curSeqId) ||
      (state.loadedSequenceName && curSeqName && state.loadedSequenceName !== curSeqName)
    );
    state.loadedSequenceId = curSeqId;
    state.loadedSequenceName = curSeqName;
    state.isPortrait = Boolean(data.isPortrait);

    let bestAudioIdx = 0;
    let highestScore = -Infinity;
    data.audioTracks.forEach((t) => {
      let score = t.clipCount === 0 ? -1000 : (Math.min(t.clipCount, 50) + 100);
      if (t.selectedCount > 0) score += 1000;
      if (t.isTargeted) score += 300;
      if (t.isMuted) score -= 600;
      const lowerName = t.name.toLowerCase();
      if (/dialog|vocal|voice|mic|speech|\bvo\b|talk/.test(lowerName)) score += 500;
      if (/music|bgm|sfx|sound fx|ambience|foley/.test(lowerName)) score -= 400;
      if (score > highestScore) {
        highestScore = score;
        bestAudioIdx = t.index;
      }
    });

    const hasPrevAudio = prevAudio !== null && prevAudio !== "" &&
      (prevAudio === "-1" || data.audioTracks.some((t) => String(t.index) === String(prevAudio)));
    const targetAudioVal = (!applyDefaults && !sequenceChanged && hasPrevAudio)
      ? prevAudio
      : String(bestAudioIdx);

    if (audioSelect) {
      audioSelect.textContent = "";
      data.audioTracks.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t.index;
        opt.textContent = `${t.name} (${t.clipCount})${t.isMuted ? " [Muted]" : ""}`;
        if (String(t.index) === targetAudioVal) opt.selected = true;
        audioSelect.appendChild(opt);
      });
      if (data.audioTracks.length > 1) {
        const mixOpt = document.createElement("option");
        mixOpt.value = "-1";
        mixOpt.textContent = "All Unmuted Tracks (Mix)";
        if (targetAudioVal === "-1") mixOpt.selected = true;
        audioSelect.appendChild(mixOpt);
      }
    }

    let safeDefaultVideoIdx = -1;
    const unmutedEmptyVideoTracks = data.videoTracks.filter((v) => v.clipCount === 0 && !v.isMuted);
    const emptyVideoTracks = data.videoTracks.filter((v) => v.clipCount === 0);
    if (unmutedEmptyVideoTracks.length > 0) {
      safeDefaultVideoIdx = unmutedEmptyVideoTracks[unmutedEmptyVideoTracks.length - 1].index;
    } else if (emptyVideoTracks.length > 0) {
      safeDefaultVideoIdx = emptyVideoTracks[emptyVideoTracks.length - 1].index;
    } else if (data.videoTracks.length > 0) {
      safeDefaultVideoIdx = data.videoTracks[data.videoTracks.length - 1].index;
    }

    const trackAdded = !sequenceChanged && prevVideoCount > 0 && data.videoTracks.length > prevVideoCount;
    const prevVideoObj = data.videoTracks.find((v) => String(v.index) === String(prevVideo));
    const prevVideoOccupied = Boolean(prevVideoObj && prevVideoObj.clipCount > 0);
    const targetVideoVal = (!applyDefaults && !sequenceChanged && !(trackAdded && prevVideoOccupied) && prevVideo !== null && prevVideo !== "" && prevVideoObj)
      ? prevVideo
      : String(safeDefaultVideoIdx);

    if (videoSelect) {
      videoSelect.textContent = "";
      data.videoTracks.forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.index;
        const status = v.clipCount === 0 ? "Empty" : `${v.clipCount} clips`;
        const mutedTag = v.isMuted ? " [Muted]" : "";
        opt.textContent = `${v.name} (${status})${mutedTag}`;
        if (String(v.index) === targetVideoVal) opt.selected = true;
        videoSelect.appendChild(opt);
      });
    }

    if (!quiet || sequenceChanged) {
      const resInfo = data.profile ? ` • ${data.profile}` : "";
      const scaleInfo = (data.scalePercent && data.scalePercent !== 100) ? ` (${data.scalePercent}% scale)` : "";
      setStatus(`Sequence "${data.sequenceName}"${resInfo}${scaleInfo} connected.`, "success");
    }
  } catch (e) {
    setStatus("Unable to read sequence tracks.", "error");
  }
}

let isSyncingTracks = false;
async function syncTracksIfSequenceChanged(opts = {}) {
  if (isSyncingTracks) return false;
  isSyncingTracks = true;
  try {
    const curSeqRaw = await evalJSX("bisikGetActiveSequenceId()");
    const curSeq = JSON.parse(curSeqRaw || "{}");
    if (curSeq.error) {
      if (state.loadedSequenceId || state.loadedSequenceName) {
        await loadTracks({ applyDefaults: false, quiet: opts.quiet === true });
        return true;
      }
      return false;
    }
    const curSeqId = curSeq.sequenceId || "";
    const curSeqName = curSeq.sequenceName || "";
    const seqChanged = (curSeqId && state.loadedSequenceId)
      ? (curSeqId !== state.loadedSequenceId)
      : Boolean(curSeqName && state.loadedSequenceName && curSeqName !== state.loadedSequenceName);
    const vCountChanged = typeof curSeq.videoTrackCount === "number" && videoSelect &&
                          curSeq.videoTrackCount !== videoSelect.options.length;
    const minAudioOpts = audioSelect ? audioSelect.options.length : 0;
    const aCountChanged = typeof curSeq.audioTrackCount === "number" && audioSelect &&
                          curSeq.audioTrackCount !== (curSeq.audioTrackCount > 1 ? minAudioOpts - 1 : minAudioOpts);
    const missingTracks = !videoSelect || videoSelect.options.length === 0 || videoSelect.value === "" ||
                          !audioSelect || audioSelect.options.length === 0 || audioSelect.value === "";
    if (seqChanged || vCountChanged || aCountChanged || missingTracks) {
      await loadTracks({ applyDefaults: false, quiet: opts.quiet === true });
      return true;
    }
  } catch (_) { }
  finally {
    isSyncingTracks = false;
  }
  return false;
}

getEl("btnRefresh")?.addEventListener("click", async (e) => {
  if (e && e.altKey) {
    if (typeof window !== "undefined") window.location.reload();
    return;
  }
  const btn = getEl("btnRefresh");
  const origText = btn ? btn.textContent : "Refresh";
  if (btn) btn.textContent = "Refreshing...";
  try {
    await loadTracks({ applyDefaults: false });
    fontPicker.initFontDropdown({ forceRefresh: true });
    fontPicker.applyFontSelection();
    colorPicker.renderColorPalette();
    wordEditor.renderWordEditor();
    const curSeqRaw = await evalJSX("bisikGetActiveSequenceId()");
    const curSeq = JSON.parse(curSeqRaw || "{}");
    if (curSeq.sequenceName) {
      setStatus(`Refreshed tracks for "${curSeq.sequenceName}".`, "success");
    } else {
      setStatus("Refreshed sequence tracks, fonts & transcript QC.", "success");
    }
  } catch (err) {
    setStatus("Unable to refresh tracks from Premiere Pro.", "error");
  } finally {
    if (btn) btn.textContent = origText;
  }
});

getEl("btnRefresh")?.addEventListener("dblclick", () => {
  if (typeof window !== "undefined") window.location.reload();
});

if (typeof window !== "undefined") {
  window.addEventListener("focus", () => {
    syncTracksIfSequenceChanged({ quiet: true });
  });
}

videoSelect?.addEventListener("mouseenter", () => syncTracksIfSequenceChanged({ quiet: true }));
audioSelect?.addEventListener("mouseenter", () => syncTracksIfSequenceChanged({ quiet: true }));

// ============================================================================
// CHUNKER, SRT & JSON I/O + SETTINGS LISTENERS
// ============================================================================
getEl("wordsPerClip")?.addEventListener("input", () => {
  wordEditor.renderWordEditor();
  saveAppSettings();
});
getEl("wordsPerClip")?.addEventListener("change", saveAppSettings);
getEl("chkDualLine")?.addEventListener("change", () => {
  wordEditor.renderWordEditor();
  saveAppSettings();
});
getEl("posPreset")?.addEventListener("change", saveAppSettings);
getEl("highlightMode")?.addEventListener("change", saveAppSettings);
getEl("langSelect")?.addEventListener("change", saveAppSettings);
getEl("styleSelect")?.addEventListener("change", saveAppSettings);
getEl("videoTrackSelect")?.addEventListener("change", saveAppSettings);
getEl("textScaleSlider")?.addEventListener("input", (e) => {
  syncTextScale(e.target.value, "slider");
  saveAppSettings();
});
getEl("textScale")?.addEventListener("input", (e) => {
  const v = parseInt(e.target.value, 10);
  if (!isNaN(v) && v >= 40 && v <= 200) {
    syncTextScale(v, "number");
    saveAppSettings();
  }
});
getEl("textScale")?.addEventListener("change", (e) => {
  syncTextScale(e.target.value);
  saveAppSettings();
});

getEl("btnExportSRT")?.addEventListener("click", () => {
  const chunks = buildWordChunks(state.words, { isPortrait: state.isPortrait });
  if (chunks.length === 0) return setStatus("No transcript to export.", "warning");
  const dlg = window.cep.fs.showSaveDialogEx("Export SRT", os.homedir(), ["srt"], "bisik.srt");
  if (!dlg.data) return;

  let srt = "";
  chunks.forEach((cObj, i) => {
    const c = cObj.words;
    const text = cObj.lines.map((l) => l.map((w) => w.text.trim()).join(" ")).join("\n");
    const startTime = c[0].start;
    const nextStart = (i < chunks.length - 1 && chunks[i + 1].words[0]) ? chunks[i + 1].words[0].start : Infinity;
    let endTime = Math.max(c[c.length - 1].end, startTime + MIN_CLIP_DURATION_SEC);
    if (endTime > nextStart) endTime = nextStart;
    srt += `${i + 1}\n${formatSrtTime(startTime)} --> ${formatSrtTime(endTime)}\n${text}\n\n`;
  });
  fs.writeFileSync(dlg.data, srt, "utf8");
  setStatus(`Saved SRT: ${path.basename(dlg.data)}`, "success");
});

getEl("btnExportJSON")?.addEventListener("click", () => {
  if (state.words.length === 0) return setStatus("No transcript to export.", "warning");
  const dlg = window.cep.fs.showSaveDialogEx("Export JSON", os.homedir(), ["json"], "bisik.json");
  if (!dlg.data) return;
  fs.writeFileSync(dlg.data, JSON.stringify(state.words, null, 2), "utf8");
  setStatus(`Saved JSON: ${path.basename(dlg.data)}`, "success");
});

getEl("btnImportFile")?.addEventListener("click", () => {
  const dlg = window.cep.fs.showOpenDialogEx(false, false, "Import SRT or JSON", os.homedir(), ["srt", "json"]);
  if (!dlg.data || !dlg.data[0]) return;
  const filePath = dlg.data[0];
  const raw = fs.readFileSync(filePath, "utf8");

  try {
    wordEditor.pushHistoryState();
    let rawImported = [];
    if (filePath.toLowerCase().endsWith(".json")) {
      rawImported = JSON.parse(raw);
    } else {
      const blocks = raw.trim().split(/\r?\n\r?\n/);
      blocks.forEach((b) => {
        const lines = b.split(/\r?\n/);
        if (lines.length >= 3 && lines[1].includes("-->")) {
          const [t0, t1] = lines[1].split("-->");
          const bStart = parseSrtTime(t0);
          const bEnd = parseSrtTime(t1);
          const tokens = lines.slice(2).join(" ").trim().split(/\s+/).filter(Boolean);
          const step = (bEnd - bStart) / Math.max(1, tokens.length);
          tokens.forEach((tok, idx) => {
            const s = Number((bStart + idx * step).toFixed(3));
            rawImported.push({
              text: tok,
              start: s,
              end: Number((s + step).toFixed(3)),
              isKeyword: autoDetectKeyword(tok),
              forceBreak: idx === tokens.length - 1
            });
          });
        }
      });
    }

    const { words, droppedCount } = validateTranscriptWords(rawImported);
    if (words.length === 0) return setStatus("No valid transcript words found in file.", "warning");
    state.words = words;
    wordEditor.renderWordEditor();
    const droppedMsg = droppedCount > 0 ? ` (${droppedCount} invalid items dropped)` : "";
    setStatus(`Imported ${state.words.length} words${droppedMsg}.`, "success");
  } catch (err) {
    setStatus(err, "error");
  }
});

// ============================================================================
// LIVE PLAYHEAD SYNC POLLING
// ============================================================================
let lastPolledSec = -1;
let lastMoveTime = Date.now();
let lastTrackSyncAt = 0;
let isPollingActive = false;

async function pollPlayheadStep() {
  if (typeof window === "undefined") return;
  const autoScroll = getEl("chkAutoScroll");
  const isSyncEnabled = !autoScroll || autoScroll.checked;
  const isVisible = typeof document !== "undefined" && !document.hidden;

  if (isVisible && isSyncEnabled && !isPollingActive) {
    isPollingActive = true;
    try {
      const now = Date.now();
      if (now - lastTrackSyncAt >= 2000) {
        lastTrackSyncAt = now;
        await syncTracksIfSequenceChanged({ quiet: true });
      }
      const posStr = await evalJSX("getPlayheadPosition()", 2000);
      const currentSec = parseFloat(posStr);
      if (!isNaN(currentSec) && currentSec >= 0) {
        if (Math.abs(currentSec - lastPolledSec) >= 0.001) {
          lastMoveTime = Date.now();
          lastPolledSec = currentSec;
          if (playheadBadge) playheadBadge.textContent = formatTime(currentSec);

          if (state.words.length > 0) {
            const activeIdx = findActiveWordIndex(state.words, currentSec);
            if (activeIdx !== state.lastActiveIndex) {
              if (state.lastActiveIndex !== -1) {
                const prev = getEl(`word-chip-${state.lastActiveIndex}`);
                if (prev) prev.classList.remove("active-playhead");
              }
              if (activeIdx !== -1) {
                const curr = getEl(`word-chip-${activeIdx}`);
                if (curr) {
                  curr.classList.add("active-playhead");
                  if (autoScroll && autoScroll.checked) {
                    curr.scrollIntoView({ behavior: "smooth", block: "nearest" });
                  }
                }
              }
              state.lastActiveIndex = activeIdx;
            }
          }
        }
      }
    } catch (_) { }
    finally {
      isPollingActive = false;
    }
  }

  let delay = 250;
  if (!isVisible || !isSyncEnabled) delay = 1000;
  else if (Date.now() - lastMoveTime > 2000) delay = 500;
  else delay = 200;
  setTimeout(pollPlayheadStep, delay);
}

if (typeof window !== "undefined") {
  setTimeout(pollPlayheadStep, 250);
}

// ============================================================================
// TRANSCRIPTION & TIMELINE RENDERING
// ============================================================================
let currentJob = null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    if (currentJob) cancelJob(currentJob);
  });
}
if (typeof process !== "undefined" && process.on) {
  process.on("exit", () => {
    if (currentJob) cancelJob(currentJob);
  });
}

try { cleanOldTempDirectories(); } catch (_) { }

const progressContainer = getEl("transcribeProgressContainer");
const progressBar = getEl("transcribeProgressBar");
const progressText = getEl("transcribeProgressText");
const btnCancelTranscribe = getEl("btnCancelTranscribe");
const btnTranscribe = getEl("btnTranscribe");

btnCancelTranscribe?.addEventListener("click", () => {
  if (currentJob && !currentJob.cancelled) {
    btnCancelTranscribe.disabled = true;
    btnCancelTranscribe.textContent = "Cancelling...";
    setStatus("Cancelling transcription...", "warning");
    cancelJob(currentJob);
  }
});

btnTranscribe?.addEventListener("click", async () => {
  if (btnTranscribe.disabled) return;
  btnTranscribe.disabled = true;
  if (btnCancelTranscribe) {
    btnCancelTranscribe.disabled = false;
    btnCancelTranscribe.textContent = "Cancel";
  }

  let job = null;
  try {
    await syncTracksIfSequenceChanged();
    const trackIdx = audioSelect ? audioSelect.value : null;
    if (trackIdx === null || trackIdx === "") {
      throw new Error("No audio track selected.");
    }
    const lang = getEl("langSelect") ? getEl("langSelect").value : "id";
    const rangeRadio = queryEl('input[name="rangeMode"]:checked');
    const rangeMode = rangeRadio ? rangeRadio.value : "entire";
    const useVad = Boolean(getEl("chkUseVad") && getEl("chkUseVad").checked);
    const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);

    if (state.words.length > 0) wordEditor.pushHistoryState();
    state.words = [];

    if (progressContainer) progressContainer.style.display = "flex";
    if (progressBar) progressBar.style.width = "0%";

    const result = await runTranscriptionPipeline({
      evalJSX,
      trackIdx,
      lang,
      rangeMode,
      extRoot,
      useVad,
      onJobCreated: (createdJob) => {
        job = createdJob;
        currentJob = createdJob;
      },
      onSequenceCaptured: (seqId) => {
        state.transcribedSequenceId = seqId;
      },
      onStatus: (msg, type) => setStatus(msg, type),
      onProgress: (pct, text) => {
        if (progressBar) progressBar.style.width = `${pct}%`;
        if (progressText) progressText.textContent = text;
      }
    });

    job = result.job;
    if (job && !job.cancelled) {
      state.words = result.words;
      if (progressBar) progressBar.style.width = "100%";
      if (progressText) progressText.textContent = "100% Done";
      wordEditor.renderWordEditor();
      setStatus(`Transcribed ${state.words.length} words via Whisper ${result.modelShortName}.`, "success");
    }
  } catch (err) {
    if (err && err._job) job = err._job;
    if (!job || !job.cancelled) {
      setStatus(err.message || String(err), "error");
    } else {
      setStatus("Transcription cancelled by user.", "warning");
    }
  } finally {
    if (btnTranscribe) btnTranscribe.disabled = false;
    if (btnCancelTranscribe) {
      btnCancelTranscribe.disabled = false;
      btnCancelTranscribe.textContent = "Cancel";
    }
    setTimeout(() => {
      if (progressContainer) progressContainer.style.display = "none";
    }, 800);
    if (job && job.dir) cleanupDirectorySafe(job.dir);
    currentJob = null;
  }
});

let renderAbortController = null;
const renderProgressContainer = getEl("renderProgressContainer");
const renderProgressText = getEl("renderProgressText");
const btnCancelRender = getEl("btnCancelRender");

btnCancelRender?.addEventListener("click", () => {
  if (renderAbortController) {
    renderAbortController.abort();
    btnCancelRender.disabled = true;
    btnCancelRender.textContent = "Cancelling...";
    setStatus("Cancelling caption render...", "warning");
  }
});

btnRender?.addEventListener("click", async () => {
  if (btnRender.disabled) return;
  btnRender.disabled = true;
  renderAbortController = typeof AbortController !== "undefined" ? new AbortController() : { signal: { aborted: false }, abort() { this.signal.aborted = true; } };

  if (renderProgressContainer) renderProgressContainer.style.display = "flex";
  if (btnCancelRender) {
    btnCancelRender.disabled = false;
    btnCancelRender.textContent = "Cancel Render";
  }

  try {
    await syncTracksIfSequenceChanged();

    const styleFile = (getEl("styleSelect") && getEl("styleSelect").value) ? getEl("styleSelect").value : "bisik_clean-cut.mogrt";
    const userDualLine = Boolean(getEl("chkDualLine") && getEl("chkDualLine").checked);
    const chunks = buildWordChunks(state.words, {
      style: styleFile,
      isDualLine: userDualLine,
      isPortrait: state.isPortrait
    });
    if (chunks.length === 0) return setStatus("No words to render.", "warning");

    let videoTrackIdx = parseInt(videoSelect.value, 10);
    if (isNaN(videoTrackIdx) || videoTrackIdx < 0) {
      await loadTracks({ applyDefaults: false });
      videoTrackIdx = parseInt(videoSelect.value, 10);
    }
    if (isNaN(videoTrackIdx) || videoTrackIdx < 0) {
      return setStatus("No target video track available in active sequence. Open a sequence and click Refresh.", "error");
    }

    const rawFont = getEl("fontSelect") ? getEl("fontSelect").value : "Arial-Black";
    const fontName = fontPicker.resolvePostScriptName(rawFont);
    const highlightMode = getEl("highlightMode").value;
    const normalizedColor = hexToNormalizedFloatRgb(state.selectedHex);
    const posMode = getEl("posPreset") ? getEl("posPreset").value : "bottom";
    const textScale = parseInt(getEl("textScale").value, 10) || 100;

    const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
    const mogrtPath = path.join(extRoot, "assets", styleFile);
    if (!fs.existsSync(mogrtPath)) {
      return setStatus(`Missing MOGRT: ${styleFile} in assets/`, "error");
    }

    const allSegments = [];
    const ACOUSTIC_LEAD_SEC = 0.06;

    chunks.forEach((chunkObj, idx) => {
      const chunk = chunkObj.words;
      const prevEnd = (idx > 0) ? allSegments[idx - 1].end : 0;
      const nextChunk = (idx < chunks.length - 1) ? chunks[idx + 1].words : null;
      const { clipStartSec, clipEndSec } = computeCaptionClipRange(chunk, nextChunk, prevEnd, ACOUSTIC_LEAD_SEC);

      const wordTimings = [];
      const formattedText = chunkObj.lines.map((line) => line.map((w) => w.text.trim()).join(" ")).join("\n");

      chunk.forEach((w) => {
        const relStart = Number(Math.max(0, w.start - clipStartSec).toFixed(3));
        const relEnd = Number(Math.max(relStart + 0.10, w.end - clipStartSec).toFixed(3));

        let kFlag = 0;
        if (highlightMode === "active") kFlag = 1;
        else if (highlightMode === "keywords") kFlag = w.isKeyword ? 2 : 0;
        else if (highlightMode === "both") kFlag = w.isKeyword ? 3 : 1;
        else if (highlightMode === "off") kFlag = 0;

        wordTimings.push({ s: relStart, e: relEnd, k: kFlag });
      });

      const clipDurationSec = Number((clipEndSec - clipStartSec).toFixed(3));
      const jsonTimingString = JSON.stringify({
        t: formattedText,
        f: fontName,
        fc: hexToNormalizedFloatRgb(state.fontColorHex || "#FFFFFF"),
        c: normalizedColor,
        bc: hexToNormalizedFloatRgb(state.boxColorHex || "#F43F5E"),
        pos: posMode,
        sc: textScale,
        d: clipDurationSec,
        w: wordTimings
      });

      allSegments.push({
        start: clipStartSec,
        end: clipEndSec,
        mogrtPath,
        text: formattedText,
        font: fontName,
        posMode,
        textScale,
        wordTimingJson: jsonTimingString
      });
    });

    if (state.transcribedSequenceId) {
      try {
        const curSeqRaw = await evalJSX("bisikGetActiveSequenceId()");
        const curSeq = JSON.parse(curSeqRaw);
        if (curSeq.sequenceId && curSeq.sequenceId !== state.transcribedSequenceId) {
          return setStatus("Active sequence changed since transcription. Switch back or re-transcribe.", "warning");
        }
      } catch (_) { }
    }

    const minStart = allSegments.length > 0 ? allSegments[0].start : 0;
    const maxEnd = allSegments.length > 0 ? allSegments[allSegments.length - 1].end + 10 : 0;
    const precheckRaw = await evalJSX(`bisikPrecheckTarget(${videoTrackIdx}, ${minStart}, ${maxEnd})`);
    if (!precheckRaw || precheckRaw === "EvalScript error.") {
      return setStatus("Premiere Pro ExtendScript error saat pre-check track. Pastikan sequence aktif.", "error");
    }
    let precheck;
    try {
      precheck = JSON.parse(precheckRaw);
    } catch (_) {
      return setStatus(`Format respons Premiere Pro tidak valid: ${precheckRaw.slice(0, 60)}`, "error");
    }
    if (precheck.error) return setStatus(precheck.error, "error");

    const hasAnyDualLine = chunks.some((c) => c.lines && c.lines.length > 1);
    const isDualLine = userDualLine || hasAnyDualLine;

    const totalInserted = await renderCaptionBatches({
      evalJSX,
      allSegments,
      mogrtPath,
      videoTrackIdx,
      fontName,
      posMode,
      isDualLine,
      textScale,
      batchSize: 20,
      signal: renderAbortController.signal,
      onProgress: ({ startIdx, endIdx, total }) => {
        const msg = `Inserting ${endIdx}/${total} captions (${fontName} • ${state.selectedHex})...`;
        if (renderProgressText) renderProgressText.textContent = msg;
        setStatus(`Inserting captions ${startIdx}-${endIdx}/${total} (${fontName} • ${state.selectedHex})...`, "info");
      }
    });

    saveAppSettings();
    await loadTracks({ applyDefaults: false });
    setStatus(`Successfully inserted ${totalInserted} captions to timeline.`, "success");
  } catch (err) {
    if (err && err.name === "AbortError") {
      await loadTracks({ applyDefaults: false }).catch(() => { });
      setStatus("Caption render cancelled.", "warning");
    } else {
      setStatus(err.message || String(err), "error");
    }
  } finally {
    btnRender.disabled = false;
    renderAbortController = null;
    if (renderProgressContainer) renderProgressContainer.style.display = "none";
  }
});

let clearConfirmTimer = null;
const btnClearTrack = getEl("btnClearTrack");
btnClearTrack?.addEventListener("click", async () => {
  await syncTracksIfSequenceChanged();
  const videoTrackIdx = parseInt(videoSelect.value, 10);
  if (isNaN(videoTrackIdx) || videoTrackIdx < 0) {
    return setStatus("No target video track available. Select an active sequence.", "warning");
  }

  if (btnClearTrack.dataset.confirming === "true") {
    clearTimeout(clearConfirmTimer);
    delete btnClearTrack.dataset.confirming;
    btnClearTrack.textContent = "Clear Track";

    try {
      const raw = await evalJSX(`clearTargetTracks(${videoTrackIdx})`);
      const res = JSON.parse(raw);
      if (res.error) return setStatus(res.error, "error");
      await loadTracks({ applyDefaults: false });
      setStatus(`Cleared ${res.removedVideo} bisik captions.`, "success");
    } catch (err) {
      setStatus(err, "error");
    }
    return;
  }

  try {
    const rawCount = await evalJSX(`bisikCountClearable(${videoTrackIdx})`);
    const countData = JSON.parse(rawCount);
    if (countData.error) return setStatus(countData.error, "error");

    const total = countData.videoCount || 0;
    if (total === 0) {
      return setStatus("No bisik caption clips found on the selected video track.", "warning");
    }

    btnClearTrack.dataset.confirming = "true";
    btnClearTrack.textContent = `Click again to confirm (${total} captions)`;
    clearConfirmTimer = setTimeout(() => {
      delete btnClearTrack.dataset.confirming;
      btnClearTrack.textContent = "Clear Track";
    }, 4000);
  } catch (e) {
    setStatus("Failed to inspect track for clearable captions.", "error");
  }
});

// Boot Studio
if (typeof window !== "undefined" && typeof document !== "undefined") {
  syncThemeWithHost();
  colorPicker.renderColorPalette();
  colorPicker.initPhotoshopColorPicker();
  styleGallery.initGalleryAndFilterListeners();
  fontPicker.initFontDropdown();
  fontPicker.initCustomFontDropdown();
  wordEditor.bindWordEditorListeners();
  loadPresets();
  loadAppSettings();
  styleGallery.renderStylePreviewGallery();
  loadTracks({ applyDefaults: false });
  if (typeof sessionStorage !== "undefined") {
    try {
      const cached = sessionStorage.getItem("bisik_cached_words");
      if (cached && (!state.words || state.words.length === 0)) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.words = parsed;
          wordEditor.renderWordEditor();
        }
      }
    } catch (_) { }
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ADOBE_TICKS_PER_SECOND,
    MIN_CLIP_DURATION_SEC,
    SPECTRUM_SWATCHES,
    BISIK_ANIMATION_STYLES,
    DEFAULT_PRESETS,
    normalizePosPreset,
    measureWordInputWidth,
    reconstructFullWords,
    buildWordChunks,
    analyzeTranscriptQC,
    computeCaptionClipRange,
    migrateStyleName,
    migrateFontName,
    formatTime,
    formatSrtTime,
    parseSrtTime,
    secondsToTimecode,
    timecodeToSeconds,
    secondsToQuantizedTicks,
    ticksToSeconds,
    jsxStringLiteral,
    writePayloadFile,
    runAsyncProcess,
    readWavDurationSec,
    mapMasterToTimeline,
    splitWordAtSpaces,
    validateTranscriptWords,
    findActiveWordIndex,
    writeJsonAtomic,
    readJsonSafe,
    hexToNormalizedFloatRgb,
    autoDetectKeyword,
    filterFillerWords,
    INDONESIAN_REDUPLICATION_WHITELIST,
    formatHumanError,
    getInstalledFontsSync: fontPicker.getInstalledFontsSync,
    initFontDropdown: fontPicker.initFontDropdown,
    initCustomFontDropdown: fontPicker.initCustomFontDropdown,
    populateCustomFontList: fontPicker.populateCustomFontList,
    syncCustomFontDisplay: fontPicker.syncCustomFontDisplay,
    cleanFontFamily: fontPicker.cleanFontFamily,
    resolvePostScriptName: fontPicker.resolvePostScriptName,
    applyFontSelection: fontPicker.applyFontSelection,
    fontPostScriptMap: fontPicker.fontPostScriptMap,
    loadRecentFonts: fontPicker.loadRecentFonts,
    saveRecentFonts: fontPicker.saveRecentFonts,
    recordRecentFont: fontPicker.recordRecentFont,
    MAX_RECENT_FONTS,
    DEFAULT_RECENT_FONTS,
    get recentFonts() { return fontPicker.recentFonts; },
    hsvToRgb,
    rgbToHsv,
    rgbToHex,
    hexToRgb,
    probeWhisperCapabilities,
    resetWhisperCapabilityCache,
    MIN_VALID_MODEL_BYTES,
    findAvailableWhisperModel,
    saveAppSettings,
    loadAppSettings,
    state
  };
}
