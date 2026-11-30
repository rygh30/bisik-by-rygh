// client/ui/fontPicker.js
// Async system font discovery with disk cache, JXA weight priority, and custom font menu

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile, execFileSync } = require("child_process");

const MAX_RECENT_FONTS = 5;
const DEFAULT_RECENT_FONTS = [
  { value: "Arial-Black", family: "Arial Black", label: "Arial Black" },
  { value: "Impact", family: "Impact", label: "Impact" },
  { value: "Montserrat-Black", family: "Montserrat Black", label: "Montserrat Black" },
  { value: "TrebuchetMS-Bold", family: "Trebuchet MS Bold", label: "Trebuchet MS Bold" },
  { value: "Georgia-Bold", family: "Georgia Bold", label: "Georgia Bold" }
];

const MAC_JXA_FONT_SCRIPT = [
  'ObjC.import("AppKit");',
  'var fm = $.NSFontManager.sharedFontManager;',
  'var fams = fm.availableFontFamilies;',
  'var r = [];',
  'for (var i = 0; i < fams.count; i++) {',
  '  var fam = ObjC.unwrap(fams.objectAtIndex(i));',
  '  var mems = fm.availableMembersOfFontFamily(fam);',
  '  var ps = fam;',
  '  if (mems && mems.count > 0) {',
  '    var chosen = null;',
  '    for (var j = 0; j < mems.count; j++) {',
  '      var candPs = ObjC.unwrap(mems.objectAtIndex(j).objectAtIndex(0));',
  '      var st = String(ObjC.unwrap(mems.objectAtIndex(j).objectAtIndex(1)) || "").toLowerCase();',
  '      var bad = /(italic|oblique|thin|light|hairline|condensed|narrow|compressed|ultralight)/.test(st);',
  '      var pref = /\\b(regular|medium|book|roman|normal)\\b/.test(st);',
  '      if (pref && !bad) { chosen = candPs; break; }',
  '      if (!chosen && !bad) { chosen = candPs; }',
  '    }',
  '    ps = chosen || ObjC.unwrap(mems.objectAtIndex(0).objectAtIndex(0));',
  '  }',
  '  r.push({ name: fam, postScript: ps });',
  '}',
  'JSON.stringify(r);'
].join(" ");

function createFontPicker({ getEl, readJsonSafe, writeJsonAtomic, settingsFile, fontCacheFile, saveAppSettings, setStatus }) {
  const fontPostScriptMap = {};
  let recentFonts = [];
  let cachedSystemFonts = null;

  function resolvePostScriptName(name) {
    if (!name) return "Arial-Black";
    const trimmed = String(name).trim();
    if (fontPostScriptMap[trimmed]) {
      return fontPostScriptMap[trimmed];
    }
    if (!/\s/.test(trimmed)) {
      return trimmed;
    }
    const noPt = trimmed.replace(/\b\d+(\.\d+)?\s*pt\b/gi, "").replace(/\s+/g, " ").trim();
    if (fontPostScriptMap[noPt]) {
      return fontPostScriptMap[noPt];
    }
    const candidateWithDash = noPt.replace(/\s+/g, "-");
    if (fontPostScriptMap[candidateWithDash]) {
      return fontPostScriptMap[candidateWithDash];
    }
    return candidateWithDash || trimmed.replace(/\s+/g, "-");
  }

  function cleanFontFamily(name) {
    if (!name) return "sans-serif";
    let target = name;
    for (const [fam, ps] of Object.entries(fontPostScriptMap)) {
      if (ps === name) {
        target = fam;
        break;
      }
    }
    return target.replace(/\s*\([^)]*\)/g, "")
      .replace(/\b\d+(\.\d+)?\s*pt\b/gi, "")
      .replace(/-(Bold|Black|Medium|Regular|Light|Thin|Italic|Oblique|Heavy|Semibold|Demi|SemiBold)$/i, "")
      .replace(/\s+(Bold|Black|Medium|Regular|Light|Thin|Italic|Oblique|Heavy|Semibold|Demi|SemiBold)$/i, "")
      .replace(/\s+/g, " ")
      .trim() || target;
  }

  function scanMacFallbackDirs(fonts) {
    const dirs = [
      "/Library/Fonts",
      "/System/Library/Fonts",
      "/System/Library/Fonts/Supplemental",
      path.join(os.homedir(), "Library/Fonts")
    ];
    dirs.forEach((dir) => {
      if (fs.existsSync(dir)) {
        try {
          fs.readdirSync(dir).forEach((file) => {
            const ext = path.extname(file).toLowerCase();
            if ([".ttf", ".otf", ".ttc", ".dfont"].includes(ext)) {
              const clean = path.basename(file, ext).replace(/[-_]/g, " ").trim();
              if (clean && !clean.startsWith(".")) fonts.add(clean);
            }
          });
        } catch (_) { }
      }
    });
  }

  function parseMacJxaOutput(out, fonts) {
    const parsed = JSON.parse(String(out || "").trim());
    if (Array.isArray(parsed)) {
      parsed.forEach((item) => {
        if (item && item.name && typeof item.name === "string" && !item.name.startsWith(".")) {
          const trimmedName = item.name.trim();
          fonts.add(trimmedName);
          if (item.postScript) {
            fontPostScriptMap[trimmedName] = String(item.postScript).trim();
          }
        }
      });
    }
  }

  function scanWindowsFontsSync(fonts) {
    const regKeys = [
      "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts",
      "HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts"
    ];
    regKeys.forEach((k) => {
      try {
        const out = execFileSync("reg", ["query", k], { encoding: "utf8", timeout: 3000 });
        out.split("\n").forEach((line) => {
          const match = line.trim().match(/^([^]+?)\s+REG_SZ\s+(.*)$/i);
          if (match && match[1]) {
            const rawName = match[1].trim();
            const fontFile = match[2] ? match[2].trim() : "";
            const clean = rawName.replace(/\s*\((TrueType|OpenType)\)\s*$/i, "").trim();
            if (clean && !clean.startsWith(".")) {
              fonts.add(clean);
              if (fontFile) {
                const fileBase = path.basename(fontFile, path.extname(fontFile)).trim();
                if (fileBase && !fileBase.startsWith(".") && !fileBase.includes(" ")) {
                  fontPostScriptMap[clean] = fileBase;
                }
              }
              if (!fontPostScriptMap[clean]) {
                fontPostScriptMap[clean] = resolvePostScriptName(clean);
              }
            }
          }
        });
      } catch (_) { }
    });

    const winDirs = [
      path.join(process.env.WINDIR || "C:\\Windows", "Fonts"),
      path.join(os.homedir(), "AppData", "Local", "Microsoft", "Windows", "Fonts")
    ];
    winDirs.forEach((dir) => {
      if (fs.existsSync(dir)) {
        try {
          fs.readdirSync(dir).forEach((file) => {
            const ext = path.extname(file).toLowerCase();
            if ([".ttf", ".otf", ".ttc"].includes(ext)) {
              const clean = path.basename(file, ext).replace(/[-_]/g, " ").trim();
              if (clean && !clean.startsWith(".")) fonts.add(clean);
            }
          });
        } catch (_) { }
      }
    });
  }

  function saveFontCache(fonts) {
    if (!fontCacheFile || !Array.isArray(fonts) || fonts.length === 0) return;
    try {
      writeJsonAtomic(fontCacheFile, {
        fonts,
        postScriptMap: fontPostScriptMap,
        updatedAt: Date.now()
      });
    } catch (_) { }
  }

  function loadFontCache() {
    if (!fontCacheFile) return null;
    try {
      const cached = readJsonSafe(fontCacheFile, null);
      if (cached && Array.isArray(cached.fonts) && cached.fonts.length > 0) {
        if (cached.postScriptMap && typeof cached.postScriptMap === "object") {
          Object.assign(fontPostScriptMap, cached.postScriptMap);
        }
        cachedSystemFonts = cached.fonts;
        return cached.fonts;
      }
    } catch (_) { }
    return null;
  }

  function getInstalledFontsSync() {
    if (cachedSystemFonts && cachedSystemFonts.length > 0) {
      return cachedSystemFonts;
    }

    const cachedFromDisk = loadFontCache();
    if (cachedFromDisk && cachedFromDisk.length > 0) {
      return cachedFromDisk;
    }

    const fonts = new Set();
    if (os.platform() === "darwin") {
      try {
        const out = execFileSync("osascript", ["-l", "JavaScript", "-e", MAC_JXA_FONT_SCRIPT], {
          encoding: "utf8",
          timeout: 4000
        });
        parseMacJxaOutput(out, fonts);
      } catch (_) {
        scanMacFallbackDirs(fonts);
      }
    } else if (os.platform() === "win32") {
      scanWindowsFontsSync(fonts);
    }

    const result = Array.from(fonts).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    cachedSystemFonts = result;
    saveFontCache(result);
    return result;
  }

  function getInstalledFontsAsync() {
    return new Promise((resolve) => {
      const fonts = new Set();
      if (os.platform() === "darwin") {
        execFile("osascript", ["-l", "JavaScript", "-e", MAC_JXA_FONT_SCRIPT], {
          encoding: "utf8",
          timeout: 6000
        }, (err, stdout) => {
          if (!err && stdout) {
            try {
              parseMacJxaOutput(stdout, fonts);
            } catch (_) {
              scanMacFallbackDirs(fonts);
            }
          } else {
            scanMacFallbackDirs(fonts);
          }
          const result = Array.from(fonts).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
          if (result.length > 0) {
            cachedSystemFonts = result;
            saveFontCache(result);
          }
          resolve(result);
        });
      } else {
        resolve(getInstalledFontsSync());
      }
    });
  }

  function loadRecentFonts(forceReload = false) {
    if (!forceReload && recentFonts && recentFonts.length > 0) {
      return recentFonts;
    }
    try {
      if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
        const stored = localStorage.getItem("bisik_recent_fonts");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            recentFonts = parsed.map((item) => (
              typeof item === "string"
                ? { value: item, family: cleanFontFamily(item), label: cleanFontFamily(item) }
                : item
            )).slice(0, MAX_RECENT_FONTS);
            return recentFonts;
          }
        }
      }
    } catch (_) { }

    try {
      const s = readJsonSafe(settingsFile, null);
      if (s && Array.isArray(s.recentFonts) && s.recentFonts.length > 0) {
        recentFonts = s.recentFonts.map((item) => (
          typeof item === "string"
            ? { value: item, family: cleanFontFamily(item), label: cleanFontFamily(item) }
            : item
        )).slice(0, MAX_RECENT_FONTS);
        return recentFonts;
      }
    } catch (_) { }

    recentFonts = [...DEFAULT_RECENT_FONTS];
    return recentFonts;
  }

  function saveRecentFonts() {
    try {
      if (typeof localStorage !== "undefined" && typeof localStorage.setItem === "function") {
        localStorage.setItem("bisik_recent_fonts", JSON.stringify(recentFonts));
      }
    } catch (_) { }
  }

  function updateRecentFontsGroup() {
    if (typeof document === "undefined") return;
    const fontSelect = getEl("fontSelect");
    if (!fontSelect) return;

    let recentGroup = getEl("recentFontsGroup");
    if (!recentGroup) {
      recentGroup = document.createElement("optgroup");
      recentGroup.id = "recentFontsGroup";
      fontSelect.insertBefore(recentGroup, fontSelect.firstChild);
    }

    recentGroup.label = `Recent Fonts (${recentFonts.length})`;
    recentGroup.textContent = "";

    recentFonts.forEach((rf) => {
      const opt = document.createElement("option");
      opt.value = rf.value;
      opt.dataset.family = rf.family || rf.label;
      opt.textContent = rf.label || rf.family || rf.value;
      recentGroup.appendChild(opt);
    });
  }

  function recordRecentFont(fontValue, familyName, label) {
    if (!fontValue) return;
    const val = String(fontValue).trim();
    const fam = String(familyName || cleanFontFamily(val) || val).trim();
    const lbl = String(label || fam || val).trim();

    const existingIdx = recentFonts.findIndex((item) => {
      const itemVal = typeof item === "string" ? item : item.value;
      const itemFam = typeof item === "object" ? item.family : "";
      return itemVal === val || (itemFam && fam && itemFam.toLowerCase() === fam.toLowerCase());
    });

    if (existingIdx !== -1) recentFonts.splice(existingIdx, 1);
    recentFonts.unshift({ value: val, family: fam, label: lbl });
    if (recentFonts.length > MAX_RECENT_FONTS) {
      recentFonts = recentFonts.slice(0, MAX_RECENT_FONTS);
    }

    saveRecentFonts();
    updateRecentFontsGroup();

    const fontSelect = getEl("fontSelect");
    if (fontSelect && fontSelect.value !== val) {
      fontSelect.value = val;
    }
  }

  function syncCustomFontDisplay() {
    if (typeof document === "undefined") return;
    const fontSelect = getEl("fontSelect");
    const display = getEl("customFontDisplay");
    if (!fontSelect || !display) return;
    const selOpt = fontSelect.options[fontSelect.selectedIndex];
    if (selOpt) {
      display.textContent = selOpt.dataset.family || selOpt.textContent;
    } else if (fontSelect.value) {
      display.textContent = cleanFontFamily(fontSelect.value);
    }
    const items = document.querySelectorAll(".custom-dropdown-item");
    items.forEach((it) => {
      it.classList.toggle("is-selected", it.dataset.value === fontSelect.value);
    });
  }

  function applyFontSelection() {
    const fontSelect = getEl("fontSelect");
    if (!fontSelect || !fontSelect.value) return;
    const fVal = fontSelect.value;
    const selOpt = fontSelect.options[fontSelect.selectedIndex];
    const familyName = selOpt ? (selOpt.dataset.family || selOpt.textContent) : cleanFontFamily(fVal);
    const labelName = selOpt ? selOpt.textContent : familyName;

    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty(
        "--preview-font-family",
        `"${familyName}", "${cleanFontFamily(fVal)}", sans-serif`
      );
      const fontBadge = getEl("typoLiveFontName");
      if (fontBadge) fontBadge.textContent = familyName;
      syncCustomFontDisplay();
    }
    recordRecentFont(fVal, familyName, labelName);
    saveAppSettings();
    setStatus(`Font applied: ${familyName}`, "info");
  }

  function openCustomFontMenu() {
    const menu = getEl("customFontMenu");
    const trigger = getEl("customFontTrigger");
    const searchInput = getEl("fontSearchInput");
    if (!menu || !trigger) return;

    menu.style.display = "flex";
    trigger.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");

    populateCustomFontList(searchInput ? searchInput.value : "");

    setTimeout(() => {
      const selectedItem = menu.querySelector(".custom-dropdown-item.is-selected");
      if (selectedItem) selectedItem.scrollIntoView({ block: "nearest" });
      if (searchInput) searchInput.focus();
    }, 20);
  }

  function closeCustomFontMenu() {
    const menu = getEl("customFontMenu");
    const trigger = getEl("customFontTrigger");
    if (!menu || !trigger) return;
    menu.style.display = "none";
    trigger.classList.remove("is-open");
    trigger.setAttribute("aria-expanded", "false");
  }

  function populateCustomFontList(filterQuery = "") {
    if (typeof document === "undefined") return;
    const fontSelect = getEl("fontSelect");
    const listEl = getEl("customFontList");
    if (!fontSelect || !listEl) return;

    const q = (filterQuery || "").trim().toLowerCase();
    listEl.textContent = "";

    let matchCount = 0;
    const groups = Array.from(fontSelect.querySelectorAll("optgroup"));

    groups.forEach((grp) => {
      const options = Array.from(grp.querySelectorAll("option"));
      const matchingOptions = options.filter((opt) => (
        !q || opt.textContent.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
      ));

      if (matchingOptions.length === 0) return;

      const grpHeader = document.createElement("div");
      grpHeader.className = "custom-dropdown-group-header";
      const rawLabel = grp.label ? grp.label.replace(/\s*\(\d+[^)]*\)/g, "").trim() : "Fonts";
      grpHeader.textContent = `${rawLabel} (${matchingOptions.length})`;
      listEl.appendChild(grpHeader);

      matchingOptions.forEach((opt) => {
        matchCount++;
        const item = document.createElement("div");
        item.className = "custom-dropdown-item";
        item.dataset.value = opt.value;
        if (opt.value === fontSelect.value) item.classList.add("is-selected");

        const labelSpan = document.createElement("span");
        labelSpan.textContent = opt.textContent;
        labelSpan.style.fontFamily = `"${opt.dataset.family || opt.textContent}", "${cleanFontFamily(opt.value)}", sans-serif`;

        const checkSpan = document.createElement("span");
        checkSpan.className = "custom-dropdown-item-check";
        checkSpan.textContent = "✓";

        item.append(labelSpan, checkSpan);
        item.addEventListener("click", (e) => {
          e.stopPropagation();
          fontSelect.value = opt.value;
          recordRecentFont(opt.value, opt.dataset.family, opt.textContent);
          syncCustomFontDisplay();
          applyFontSelection();
          closeCustomFontMenu();
          populateCustomFontList();
        });

        listEl.appendChild(item);
      });
    });

    if (matchCount === 0) {
      const empty = document.createElement("div");
      empty.className = "custom-dropdown-empty";
      empty.textContent = `No fonts matching "${filterQuery}"`;
      listEl.appendChild(empty);
    }
  }

  function renderSystemFontOptions(systemFonts) {
    const fontSelect = getEl("fontSelect");
    const systemGroup = getEl("systemFontsGroup");
    if (!fontSelect || !systemGroup) return;

    const prevVal = fontSelect.value;
    if (!systemFonts || systemFonts.length === 0) {
      systemGroup.label = "Installed System Fonts (None detected)";
      return;
    }

    systemGroup.label = `Installed System Fonts (${systemFonts.length})`;
    systemGroup.textContent = "";

    const searchInput = getEl("fontSearchInput");
    if (searchInput) {
      searchInput.placeholder = `Search ${systemFonts.length}+ fonts...`;
    }

    systemFonts.forEach((fontName) => {
      const opt = document.createElement("option");
      const psName = resolvePostScriptName(fontName);
      opt.value = psName;
      opt.dataset.family = fontName;
      opt.textContent = fontName;
      systemGroup.appendChild(opt);
    });

    if (prevVal) fontSelect.value = prevVal;
    populateCustomFontList(searchInput ? searchInput.value : "");
    syncCustomFontDisplay();
  }

  function initFontDropdown({ forceRefresh = false } = {}) {
    const fontSelect = getEl("fontSelect");
    if (!fontSelect) return;

    loadRecentFonts();
    updateRecentFontsGroup();

    if (!forceRefresh) {
      const diskFonts = loadFontCache();
      if (diskFonts && diskFonts.length > 0) {
        renderSystemFontOptions(diskFonts);
      }
    } else {
      cachedSystemFonts = null;
    }

    fontSelect.removeEventListener("change", applyFontSelection);
    fontSelect.addEventListener("change", applyFontSelection);
    fontSelect.removeEventListener("input", applyFontSelection);
    fontSelect.addEventListener("input", applyFontSelection);

    // Refresh font list asynchronously so panel startup never blocks UI
    getInstalledFontsAsync().then((freshFonts) => {
      if (freshFonts && freshFonts.length > 0) {
        renderSystemFontOptions(freshFonts);
      }
    }).catch(() => { });

    populateCustomFontList();
    syncCustomFontDisplay();
  }

  function initCustomFontDropdown() {
    if (typeof document === "undefined") return;
    const trigger = getEl("customFontTrigger");
    const menu = getEl("customFontMenu");
    const searchInput = getEl("fontSearchInput");
    const clearBtn = getEl("fontSearchClear");
    const fontSelect = getEl("fontSelect");

    if (!trigger || !menu || !fontSelect) return;

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (menu.style.display === "none" || !menu.style.display) {
        openCustomFontMenu();
      } else {
        closeCustomFontMenu();
      }
    });

    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const val = e.target.value;
        if (clearBtn) clearBtn.style.display = val ? "flex" : "none";
        populateCustomFontList(val);
      });

      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          closeCustomFontMenu();
          trigger.focus();
        } else if (e.key === "Enter") {
          const firstItem = menu.querySelector(".custom-dropdown-item");
          if (firstItem) firstItem.click();
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (searchInput) {
          searchInput.value = "";
          searchInput.focus();
        }
        clearBtn.style.display = "none";
        populateCustomFontList("");
      });
    }

    document.addEventListener("pointerdown", (e) => {
      const wrap = getEl("customFontWrapper");
      if (wrap && !wrap.contains(e.target)) {
        closeCustomFontMenu();
      }
    });

    fontSelect.addEventListener("change", syncCustomFontDisplay);
    populateCustomFontList();
    syncCustomFontDisplay();
  }

  return {
    fontPostScriptMap,
    resolvePostScriptName,
    cleanFontFamily,
    getInstalledFontsSync,
    getInstalledFontsAsync,
    loadRecentFonts,
    saveRecentFonts,
    recordRecentFont,
    updateRecentFontsGroup,
    initFontDropdown,
    initCustomFontDropdown,
    populateCustomFontList,
    syncCustomFontDisplay,
    applyFontSelection,
    get recentFonts() { return recentFonts; },
    invalidateCache: () => { cachedSystemFonts = null; }
  };
}

module.exports = {
  MAX_RECENT_FONTS,
  DEFAULT_RECENT_FONTS,
  createFontPicker
};
