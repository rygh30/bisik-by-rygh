// client/ui/colorPicker.js
// 4x2 Quick Swatch Palette & Photoshop-style HSV Color Picker Modal

function hsvToRgb(h, s, v) {
  s /= 100;
  v /= 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h >= 0 && h < 60) { r = c; g = x; b = 0; }
  else if (h >= 60 && h < 120) { r = x; g = c; b = 0; }
  else if (h >= 120 && h < 180) { r = 0; g = c; b = x; }
  else if (h >= 180 && h < 240) { r = 0; g = x; b = c; }
  else if (h >= 240 && h < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255)
  };
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, v = max;
  const d = max - min;
  s = max === 0 ? 0 : d / max;
  if (max !== min) {
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else if (max === b) h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), v: Math.round(v * 100) };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex) {
  let c = String(hex || "").replace(/^#/, "");
  if (c.length === 3) c = c.split("").map((x) => x + x).join("");
  if (c.length !== 6) return { r: 255, g: 255, b: 255 };
  return {
    r: parseInt(c.slice(0, 2), 16) || 0,
    g: parseInt(c.slice(2, 4), 16) || 0,
    b: parseInt(c.slice(4, 6), 16) || 0
  };
}

function createColorPicker({ state, getEl, swatches, saveAppSettings, setStatus }) {
  let psTarget = "highlight";
  const psState = { h: 46, s: 100, v: 100, initialHex: "#FFC400", currentHex: "#FFC400" };

  function applyPreviewHex(target, hex) {
    if (typeof document === "undefined") return;
    if (target === "font") {
      document.documentElement.style.setProperty("--preview-font-color", hex);
      const fontDot = getEl("fontColorDot");
      const fontLabel = getEl("fontColorHexLabel");
      if (fontDot) fontDot.style.background = hex;
      if (fontLabel) fontLabel.textContent = hex;
      const typoColorDot = getEl("typoLiveColorDot");
      const typoColorText = getEl("typoLiveColorText");
      if (typoColorDot) typoColorDot.style.background = hex;
      if (typoColorText) typoColorText.textContent = hex;
    } else if (target === "box") {
      document.documentElement.style.setProperty("--preview-box-color", hex);
      const boxDot = getEl("boxColorDot");
      const boxLabel = getEl("boxColorHexLabel");
      if (boxDot) boxDot.style.background = hex;
      if (boxLabel) boxLabel.textContent = hex;
    } else {
      document.documentElement.style.setProperty("--preview-accent", hex);
      const hlDot = getEl("highlightColorDot");
      const activeHexLabel = getEl("activeHexLabel");
      if (hlDot) hlDot.style.background = hex;
      if (activeHexLabel) activeHexLabel.textContent = hex;
    }
  }

  function renderColorPalette() {
    if (typeof document !== "undefined") {
      applyPreviewHex("highlight", state.selectedHex);
      applyPreviewHex("font", state.fontColorHex || "#FFFFFF");
      applyPreviewHex("box", state.boxColorHex || "#F43F5E");

      const boxFont = getEl("btnOpenFontColorPicker");
      const boxHl = getEl("btnOpenHighlightColorPicker");
      const boxBc = getEl("btnOpenBoxColorPicker");
      if (boxFont) boxFont.classList.toggle("active-target", state.colorTarget === "font");
      if (boxHl) boxHl.classList.toggle("active-target", state.colorTarget === "highlight");
      if (boxBc) boxBc.classList.toggle("active-target", state.colorTarget === "box");

      const pillBc = getEl("targetBtnParticle");
      const pillHl = getEl("targetBtnHighlight");
      const pillFont = getEl("targetBtnFont");
      if (pillBc) pillBc.classList.toggle("active", state.colorTarget === "box");
      if (pillHl) pillHl.classList.toggle("active", state.colorTarget === "highlight");
      if (pillFont) pillFont.classList.toggle("active", state.colorTarget === "font");
    }

    const swatchContainer = getEl("colorSwatchContainer");
    if (swatchContainer) {
      swatchContainer.textContent = "";
      const activeTargetHex = (state.colorTarget === "box")
        ? (state.boxColorHex || "#F43F5E")
        : (state.colorTarget === "font")
          ? (state.fontColorHex || "#FFFFFF")
          : (state.selectedHex || "#FFC400");

      swatches.forEach((sw) => {
        const btn = document.createElement("div");
        btn.className = "color-swatch" + (activeTargetHex.toUpperCase() === sw.hex.toUpperCase() ? " active" : "");
        btn.title = sw.fullName + " (" + sw.hex + ") - Apply to " + (state.colorTarget === "box" ? "Particle / Box Color" : (state.colorTarget === "font" ? "Font Color" : "Highlight Color"));

        const dot = document.createElement("span");
        dot.className = "swatch-dot";
        dot.style.background = sw.hex;
        const nameSpan = document.createElement("span");
        nameSpan.textContent = sw.name;
        btn.append(dot, nameSpan);

        btn.addEventListener("click", () => {
          if (state.colorTarget === "box") {
            state.boxColorHex = sw.hex;
            setStatus(`Particle color applied: ${sw.name} (${sw.hex})`, "info");
          } else if (state.colorTarget === "font") {
            state.fontColorHex = sw.hex;
            setStatus(`Font color applied: ${sw.name} (${sw.hex})`, "info");
          } else {
            state.selectedHex = sw.hex;
            setStatus(`Highlight color applied: ${sw.name} (${sw.hex})`, "info");
          }
          renderColorPalette();
          saveAppSettings();
        });
        swatchContainer.appendChild(btn);
      });
    }
  }

  function drawHueBar() {
    const canvas = getEl("psHueCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0 / 6, "#FF0000");
    grad.addColorStop(1 / 6, "#FFFF00");
    grad.addColorStop(2 / 6, "#00FF00");
    grad.addColorStop(3 / 6, "#00FFFF");
    grad.addColorStop(4 / 6, "#0000FF");
    grad.addColorStop(5 / 6, "#FF00FF");
    grad.addColorStop(6 / 6, "#FF0000");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawSatValBox() {
    const canvas = getEl("psSatValCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const pureHueRgb = hsvToRgb(psState.h, 100, 100);
    const pureHueHex = rgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);

    const gradH = ctx.createLinearGradient(0, 0, canvas.width, 0);
    gradH.addColorStop(0, "#FFFFFF");
    gradH.addColorStop(1, pureHueHex);
    ctx.fillStyle = gradH;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const gradV = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradV.addColorStop(0, "rgba(0,0,0,0)");
    gradV.addColorStop(1, "#000000");
    ctx.fillStyle = gradV;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function syncPsInputs(source) {
    const rgb = hsvToRgb(psState.h, psState.s, psState.v);
    psState.currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);

    const prevNew = getEl("psPreviewNew");
    if (prevNew) prevNew.style.background = psState.currentHex;

    applyPreviewHex(psTarget, psState.currentHex);

    if (source !== "hsb") {
      if (getEl("psInputH")) getEl("psInputH").value = psState.h;
      if (getEl("psInputS")) getEl("psInputS").value = psState.s;
      if (getEl("psInputB")) getEl("psInputB").value = psState.v;
    }
    if (source !== "rgb") {
      if (getEl("psInputR")) getEl("psInputR").value = rgb.r;
      if (getEl("psInputG")) getEl("psInputG").value = rgb.g;
      if (getEl("psInputBlue")) getEl("psInputBlue").value = rgb.b;
    }
    if (source !== "hex") {
      if (getEl("psInputHex")) getEl("psInputHex").value = psState.currentHex.replace("#", "");
    }

    const satCanvas = getEl("psSatValCanvas");
    const cursor = getEl("psSatValCursor");
    if (satCanvas && cursor) {
      cursor.style.left = `${(psState.s / 100) * satCanvas.width}px`;
      cursor.style.top = `${(1 - psState.v / 100) * satCanvas.height}px`;
    }

    const hueCanvas = getEl("psHueCanvas");
    const hueSlider = getEl("psHueSlider");
    if (hueCanvas && hueSlider) {
      hueSlider.style.top = `${(psState.h / 360) * hueCanvas.height}px`;
    }
  }

  function openPhotoshopColorPicker(target) {
    psTarget = target;
    const modal = getEl("psColorModal");
    const title = getEl("psModalTitle");
    if (!modal) return;

    const initialHex = (target === "font")
      ? (state.fontColorHex || "#FFFFFF")
      : (target === "box")
        ? (state.boxColorHex || "#F43F5E")
        : (state.selectedHex || "#FFC400");
    psState.initialHex = initialHex;
    psState.currentHex = initialHex;

    if (title) {
      title.textContent = (target === "font")
        ? "Color Picker (Font Color)"
        : (target === "box")
          ? "Color Picker (Particle / Box Color)"
          : "Color Picker (Highlight Color)";
    }

    const rgb = hexToRgb(initialHex);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    psState.h = hsv.h;
    psState.s = hsv.s;
    psState.v = hsv.v;

    const prevCurrent = getEl("psPreviewCurrent");
    if (prevCurrent) prevCurrent.style.background = initialHex;

    modal.style.display = "flex";
    drawHueBar();
    drawSatValBox();
    syncPsInputs("init");
  }

  function initPhotoshopColorPicker() {
    getEl("btnOpenFontColorPicker")?.addEventListener("click", () => {
      state.colorTarget = "font";
      renderColorPalette();
      openPhotoshopColorPicker("font");
    });
    getEl("btnOpenHighlightColorPicker")?.addEventListener("click", () => {
      state.colorTarget = "highlight";
      renderColorPalette();
      openPhotoshopColorPicker("highlight");
    });
    getEl("btnOpenBoxColorPicker")?.addEventListener("click", () => {
      state.colorTarget = "box";
      renderColorPalette();
      openPhotoshopColorPicker("box");
    });

    getEl("targetBtnParticle")?.addEventListener("click", () => {
      state.colorTarget = "box";
      renderColorPalette();
    });
    getEl("targetBtnHighlight")?.addEventListener("click", () => {
      state.colorTarget = "highlight";
      renderColorPalette();
    });
    getEl("targetBtnFont")?.addEventListener("click", () => {
      state.colorTarget = "font";
      renderColorPalette();
    });

    const modal = getEl("psColorModal");
    const closeModal = () => { if (modal) modal.style.display = "none"; };
    const cancelAndRestore = () => {
      applyPreviewHex(psTarget, psState.initialHex);
      closeModal();
    };

    getEl("psBtnCancel")?.addEventListener("click", cancelAndRestore);
    modal?.addEventListener("click", (e) => {
      if (e.target === modal) cancelAndRestore();
    });

    getEl("psBtnOk")?.addEventListener("click", () => {
      if (psTarget === "font") {
        state.fontColorHex = psState.currentHex;
        setStatus(`Font color set to ${state.fontColorHex}.`, "info");
      } else if (psTarget === "box") {
        state.boxColorHex = psState.currentHex;
        setStatus(`Particle color set to ${state.boxColorHex}.`, "info");
      } else {
        state.selectedHex = psState.currentHex;
        setStatus(`Highlight color set to ${state.selectedHex}.`, "info");
      }
      closeModal();
      renderColorPalette();
      saveAppSettings();
    });

    const hueBox = getEl("psHueBox");
    let isDraggingHue = false;
    const updateHue = (e) => {
      const rect = hueBox.getBoundingClientRect();
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      psState.h = Math.round((y / rect.height) * 360);
      if (psState.h >= 360) psState.h = 0;
      drawSatValBox();
      syncPsInputs("hue");
    };
    hueBox?.addEventListener("mousedown", (e) => {
      isDraggingHue = true;
      updateHue(e);
    });

    const satBox = getEl("psSpectrumBox");
    let isDraggingSatVal = false;
    const updateSatVal = (e) => {
      const rect = satBox.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      psState.s = Math.round((x / rect.width) * 100);
      psState.v = Math.round((1 - y / rect.height) * 100);
      syncPsInputs("satval");
    };
    satBox?.addEventListener("mousedown", (e) => {
      isDraggingSatVal = true;
      updateSatVal(e);
    });

    if (typeof window !== "undefined") {
      window.addEventListener("mousemove", (e) => {
        if (isDraggingHue) updateHue(e);
        if (isDraggingSatVal) updateSatVal(e);
      });
      window.addEventListener("mouseup", () => {
        isDraggingHue = false;
        isDraggingSatVal = false;
      });
    }

    getEl("psInputHex")?.addEventListener("input", (e) => {
      const val = e.target.value.trim().replace(/^#/, "");
      if (/^[0-9A-Fa-f]{6}$/.test(val)) {
        const rgb = hexToRgb(val);
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        psState.h = hsv.h;
        psState.s = hsv.s;
        psState.v = hsv.v;
        drawSatValBox();
        syncPsInputs("hex");
      }
    });

    const onRgbInput = () => {
      const r = parseInt(getEl("psInputR")?.value || "0", 10);
      const g = parseInt(getEl("psInputG")?.value || "0", 10);
      const b = parseInt(getEl("psInputBlue")?.value || "0", 10);
      const hsv = rgbToHsv(r, g, b);
      psState.h = hsv.h;
      psState.s = hsv.s;
      psState.v = hsv.v;
      drawSatValBox();
      syncPsInputs("rgb");
    };
    getEl("psInputR")?.addEventListener("input", onRgbInput);
    getEl("psInputG")?.addEventListener("input", onRgbInput);
    getEl("psInputBlue")?.addEventListener("input", onRgbInput);

    const onHsbInput = () => {
      psState.h = Math.max(0, Math.min(360, parseInt(getEl("psInputH")?.value || "0", 10)));
      psState.s = Math.max(0, Math.min(100, parseInt(getEl("psInputS")?.value || "0", 10)));
      psState.v = Math.max(0, Math.min(100, parseInt(getEl("psInputB")?.value || "0", 10)));
      drawSatValBox();
      syncPsInputs("hsb");
    };
    getEl("psInputH")?.addEventListener("input", onHsbInput);
    getEl("psInputS")?.addEventListener("input", onHsbInput);
    getEl("psInputB")?.addEventListener("input", onHsbInput);
  }

  return {
    renderColorPalette,
    openPhotoshopColorPicker,
    initPhotoshopColorPicker
  };
}

module.exports = {
  hsvToRgb,
  rgbToHsv,
  rgbToHex,
  hexToRgb,
  createColorPicker
};
