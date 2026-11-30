// client/ui/wordEditor.js
// Interactive word-chip grid, Undo/Redo stack, QC badges, and cleaning controls

const {
  splitWordAtSpaces,
  filterFillerWords,
  measureWordInputWidth,
  analyzeTranscriptQC
} = require("../lib/transcript.js");

function createSvgIcon(paths, stroke = false) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "10");
  svg.setAttribute("height", "10");
  svg.setAttribute("viewBox", "0 0 24 24");
  if (stroke) {
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.5");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
  } else {
    svg.setAttribute("fill", "currentColor");
  }
  paths.forEach((spec) => {
    const el = document.createElementNS(ns, spec.tag);
    Object.entries(spec.attrs).forEach(([k, v]) => el.setAttribute(k, v));
    svg.appendChild(el);
  });
  return svg;
}

function createWordEditor({ state, getEl, evalJSX, setStatus, saveAppSettings }) {
  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 30;

  function updateUndoRedoButtons() {
    const btnU = getEl("btnUndo");
    const btnR = getEl("btnRedo");
    if (btnU) btnU.disabled = undoStack.length === 0;
    if (btnR) btnR.disabled = redoStack.length === 0;
  }

  function pushHistoryState() {
    if (state.words.length === 0) return;
    const snapshot = JSON.stringify(state.words);
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snapshot) return;
    undoStack.push(snapshot);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    updateUndoRedoButtons();
  }

  function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(JSON.stringify(state.words));
    const prevJson = undoStack.pop();
    state.words = JSON.parse(prevJson);
    renderWordEditor();
    updateUndoRedoButtons();
    setStatus("Undo action applied.", "info");
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(JSON.stringify(state.words));
    const nextJson = redoStack.pop();
    state.words = JSON.parse(nextJson);
    renderWordEditor();
    updateUndoRedoButtons();
    setStatus("Redo action applied.", "info");
  }

  function renderWordEditor() {
    const wordGrid = getEl("wordGrid");
    const wordCountBadge = getEl("wordCountBadge");
    const btnRender = getEl("btnRender");
    if (!wordGrid) return;

    wordGrid.textContent = "";

    let hasMultiWord = false;
    for (let i = 0; i < state.words.length; i++) {
      const w = state.words[i];
      if (w && w.text && /\s+/.test(w.text.trim())) {
        hasMultiWord = true;
        break;
      }
    }
    if (hasMultiWord) {
      const flattened = [];
      for (let i = 0; i < state.words.length; i++) {
        const w = state.words[i];
        if (w && w.text && /\s+/.test(w.text.trim())) {
          flattened.push(...splitWordAtSpaces(w));
        } else {
          flattened.push(w);
        }
      }
      state.words = flattened;
    }

    const activeWords = state.words.filter((w) => w.text && w.text.trim().length > 0);
    if (wordCountBadge) wordCountBadge.textContent = `(${activeWords.length})`;

    const qcBadge = getEl("qcStatusBadge");
    if (state.words.length === 0) {
      if (qcBadge) qcBadge.style.display = "none";
      const emptyDiv = document.createElement("div");
      emptyDiv.style.cssText = "color:var(--muted); font-size:var(--f-sm); padding:var(--s-4); text-align:center; width:100%;";
      emptyDiv.textContent = "No transcript loaded. Transcribe an audio track or import an SRT/JSON file.";
      wordGrid.appendChild(emptyDiv);
      if (btnRender) btnRender.disabled = true;
      if (typeof sessionStorage !== "undefined") {
        try { sessionStorage.removeItem("bisik_cached_words"); } catch (_) { }
      }
      return;
    }

    const { totalIssues, wordWarnings } = analyzeTranscriptQC(state.words, {
      isPortrait: Boolean(state.isPortrait)
    });

    if (qcBadge) {
      qcBadge.style.display = "inline-flex";
      if (totalIssues > 0) {
        qcBadge.className = "qc-badge-warn";
        qcBadge.textContent = `QC: ${totalIssues} Over-Limit`;
        qcBadge.title = `${totalIssues} subtitle clip(s) exceed standard 38 CPL (characters/line) or 20 CPS (reading speed)`;
      } else {
        qcBadge.className = "qc-badge-ok";
        qcBadge.textContent = "QC: Pass";
        qcBadge.title = "All subtitles comply with standard broadcast CPL (≤38) & CPS (≤20)";
      }
    }

    const starPaths = [{ tag: "path", attrs: { d: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" } }];
    const breakPaths = [
      { tag: "path", attrs: { d: "M9 10L4 15l5 5" } },
      { tag: "path", attrs: { d: "M20 4v7a4 4 0 0 1-4 4H4" } }
    ];
    const delPaths = [
      { tag: "line", attrs: { x1: "18", y1: "6", x2: "6", y2: "18" } },
      { tag: "line", attrs: { x1: "6", y1: "6", x2: "18", y2: "18" } }
    ];

    state.words.forEach((w, idx) => {
      const chip = document.createElement("div");
      let cls = "word-chip";
      if (w.isKeyword) cls += " is-keyword";
      if (w.forceBreak) cls += " force-break";
      const qcWarn = wordWarnings.get(w);
      if (qcWarn) {
        cls += qcWarn.isOverCPS ? " has-qc-danger" : " has-qc-issue";
      }
      chip.className = cls;
      chip.id = `word-chip-${idx}`;

      const timeBadge = document.createElement("span");
      timeBadge.className = "word-time";
      timeBadge.textContent = `${w.start.toFixed(1)}s`;
      timeBadge.tabIndex = 0;
      timeBadge.setAttribute("role", "button");
      timeBadge.setAttribute("aria-label", `Seek to ${w.start.toFixed(1)} seconds`);
      const seekTime = () => evalJSX(`setPlayheadPosition(${w.start})`);
      timeBadge.addEventListener("click", seekTime);
      timeBadge.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          seekTime();
        }
      });

      const input = document.createElement("input");
      input.type = "text";
      input.className = "word-input";
      input.value = w.text;
      input.style.width = `${measureWordInputWidth(w.text)}px`;

      let editHistorySaved = false;
      input.addEventListener("focus", () => {
        editHistorySaved = false;
        evalJSX(`setPlayheadPosition(${w.start})`).catch(() => { });
      });
      input.addEventListener("input", (e) => {
        if (!editHistorySaved) {
          pushHistoryState();
          editHistorySaved = true;
        }
        state.words[idx].text = e.target.value;
        input.style.width = `${measureWordInputWidth(e.target.value)}px`;
      });
      input.addEventListener("change", () => {
        const val = (input.value || "").trim();
        if (/\s+/.test(val)) {
          if (!editHistorySaved) pushHistoryState();
          const splitted = splitWordAtSpaces({ ...state.words[idx], text: val });
          state.words.splice(idx, 1, ...splitted);
        }
        renderWordEditor();
      });

      const starBtn = document.createElement("span");
      starBtn.className = "chip-btn star-btn";
      starBtn.appendChild(createSvgIcon(starPaths, false));
      starBtn.title = "Toggle Keyword Highlight";
      starBtn.tabIndex = 0;
      starBtn.setAttribute("role", "button");
      starBtn.setAttribute("aria-label", "Toggle Keyword Highlight");
      const toggleStar = () => {
        pushHistoryState();
        state.words[idx].isKeyword = !state.words[idx].isKeyword;
        chip.classList.toggle("is-keyword", state.words[idx].isKeyword);
      };
      starBtn.addEventListener("click", toggleStar);
      starBtn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleStar();
        }
      });

      const breakBtn = document.createElement("span");
      breakBtn.className = "chip-btn break-btn";
      breakBtn.appendChild(createSvgIcon(breakPaths, true));
      breakBtn.title = "Force Clip Break";
      breakBtn.tabIndex = 0;
      breakBtn.setAttribute("role", "button");
      breakBtn.setAttribute("aria-label", "Force Clip Break");
      const toggleBreak = () => {
        pushHistoryState();
        state.words[idx].forceBreak = !state.words[idx].forceBreak;
        chip.classList.toggle("force-break", state.words[idx].forceBreak);
      };
      breakBtn.addEventListener("click", toggleBreak);
      breakBtn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleBreak();
        }
      });

      const delBtn = document.createElement("span");
      delBtn.className = "chip-btn del-btn";
      delBtn.appendChild(createSvgIcon(delPaths, true));
      delBtn.title = "Delete Word";
      delBtn.tabIndex = 0;
      delBtn.setAttribute("role", "button");
      delBtn.setAttribute("aria-label", "Delete Word");
      const deleteWord = () => {
        pushHistoryState();
        state.words.splice(idx, 1);
        renderWordEditor();
      };
      delBtn.addEventListener("click", deleteWord);
      delBtn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          deleteWord();
        }
      });

      chip.append(timeBadge, input, starBtn, breakBtn, delBtn);
      if (qcWarn && qcWarn.isEnd) {
        const qcPill = document.createElement("span");
        qcPill.className = `qc-pill ${qcWarn.isOverCPS ? "qc-badge-danger" : "qc-badge-warn"}`;
        const reasons = [];
        if (qcWarn.isOverCPS) reasons.push(`${qcWarn.cps.toFixed(1)} CPS (>20)`);
        if (qcWarn.isOverCPL) reasons.push(`${qcWarn.maxCpl} CPL (>38)`);
        qcPill.textContent = qcWarn.isOverCPS ? `${qcWarn.cps.toFixed(0)} cps` : `${qcWarn.maxCpl} cpl`;
        qcPill.title = `QC Warning: ${reasons.join(", ")}`;
        chip.appendChild(qcPill);
      }
      wordGrid.appendChild(chip);
    });

    if (typeof sessionStorage !== "undefined") {
      try {
        if (state.words && state.words.length > 0) {
          sessionStorage.setItem("bisik_cached_words", JSON.stringify(state.words));
        }
      } catch (_) { }
    }

    if (btnRender) btnRender.disabled = false;
  }

  function bindWordEditorListeners() {
    getEl("btnUndo")?.addEventListener("click", undo);
    getEl("btnRedo")?.addEventListener("click", redo);

    if (typeof window !== "undefined") {
      window.addEventListener("keydown", (e) => {
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA") return;

        const isMac = (typeof navigator !== "undefined" && navigator.platform.toUpperCase().indexOf("MAC") >= 0);
        const modKey = isMac ? e.metaKey : e.ctrlKey;
        if (modKey && e.key.toLowerCase() === "z") {
          if (e.shiftKey) {
            e.preventDefault();
            redo();
          } else {
            e.preventDefault();
            undo();
          }
        } else if (!isMac && modKey && e.key.toLowerCase() === "y") {
          e.preventDefault();
          redo();
        }
      });
    }

    getEl("chkRemoveFillers")?.addEventListener("change", saveAppSettings);
    getEl("chkRemoveStutters")?.addEventListener("change", saveAppSettings);

    getEl("btnCleanFillers")?.addEventListener("click", () => {
      if (state.words.length === 0) {
        return setStatus("No transcript loaded to clean.", "warning");
      }

      const chkFillers = getEl("chkRemoveFillers");
      const chkStutters = getEl("chkRemoveStutters");
      const removeFillers = chkFillers ? chkFillers.checked : true;
      const removeStutters = chkStutters ? chkStutters.checked : false;
      const lang = getEl("langSelect")?.value || "id";

      if (!removeFillers && !removeStutters) {
        return setStatus("Enable Remove Fillers or Remove Stutters to clean.", "info");
      }

      const before = state.words.length;
      const filtered = filterFillerWords(state.words, { removeFillers, removeStutters, lang });
      const removedCount = before - filtered.length;

      if (removedCount > 0) {
        pushHistoryState();
        state.words = filtered;
        renderWordEditor();
        setStatus(`Cleaned ${removedCount} filler word(s) & stutter(s).`, "success");
      } else {
        setStatus("No filler words or stutters detected in transcript.", "info");
      }
    });

    let clearTranscriptTimer = null;
    const btnClearTranscript = getEl("btnClearTranscript");
    btnClearTranscript?.addEventListener("click", () => {
      if (state.words.length === 0) {
        return setStatus("Transcript is already empty.", "info");
      }

      if (btnClearTranscript.dataset.confirming === "true") {
        clearTimeout(clearTranscriptTimer);
        delete btnClearTranscript.dataset.confirming;
        btnClearTranscript.textContent = "Clear";
        pushHistoryState();
        state.words = [];
        renderWordEditor();
        setStatus("Transcript cleared (Press ↺ to Undo).", "info");
        return;
      }

      btnClearTranscript.dataset.confirming = "true";
      btnClearTranscript.textContent = "Confirm?";
      clearTranscriptTimer = setTimeout(() => {
        delete btnClearTranscript.dataset.confirming;
        btnClearTranscript.textContent = "Clear";
      }, 3500);
    });

    getEl("btnReplaceAll")?.addEventListener("click", () => {
      const findStr = getEl("findInput")?.value.trim();
      const replStr = getEl("replaceInput")?.value.trim() || "";
      if (!findStr || state.words.length === 0) return;
      pushHistoryState();
      let count = 0;
      state.words.forEach((w) => {
        const clean = w.text.replace(/[.,?!]+$/, "");
        const punct = w.text.slice(clean.length);
        if (clean.toLowerCase() === findStr.toLowerCase()) {
          w.text = replStr + punct;
          count++;
        }
      });
      renderWordEditor();
      setStatus(`Replaced ${count} word(s).`, "info");
    });

    getEl("btnCapitalize")?.addEventListener("click", () => {
      if (state.words.length === 0) return;
      pushHistoryState();
      state.caseMode = (state.caseMode + 1) % 3;
      state.words.forEach((w) => {
        if (state.caseMode === 1) w.text = w.text.toUpperCase();
        else if (state.caseMode === 2) w.text = w.text.toLowerCase();
        else w.text = w.text.charAt(0).toUpperCase() + w.text.slice(1).toLowerCase();
      });
      renderWordEditor();
    });
  }

  return {
    pushHistoryState,
    undo,
    redo,
    updateUndoRedoButtons,
    renderWordEditor,
    bindWordEditorListeners
  };
}

module.exports = {
  createWordEditor
};
