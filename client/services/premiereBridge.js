// client/services/premiereBridge.js
// ExtendScript bridge, safe payload serialization inside bisik_scratch, and chunked batch rendering

const fs = require("fs");
const path = require("path");
const { getSafeTempRoot } = require("../lib/whisper.js");

function jsxStringLiteral(s) {
  return JSON.stringify(String(s))
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function writePayloadFile(payloadObj) {
  const payloadsRoot = path.join(getSafeTempRoot(), "payloads");
  if (!fs.existsSync(payloadsRoot)) {
    fs.mkdirSync(payloadsRoot, { recursive: true });
  }
  const dir = fs.mkdtempSync(path.join(payloadsRoot, "bisik_payload_"));
  const file = path.join(dir, "payload.json");
  fs.writeFileSync(file, JSON.stringify(payloadObj), "utf8");
  return file;
}

function removePayloadFile(payloadPath) {
  try {
    if (payloadPath && fs.existsSync(payloadPath)) {
      fs.unlinkSync(payloadPath);
      const pDir = path.dirname(payloadPath);
      if (fs.existsSync(pDir)) fs.rmdirSync(pDir);
    }
  } catch (_) { }
}

function evalJSXWithBridge(csInterface, script, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    let timer = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        reject(new Error(`ExtendScript call timed out after ${timeoutMs}ms: ${script.slice(0, 80)}`));
      }, timeoutMs);
    }
    try {
      if (!csInterface || !csInterface.evalScript) {
        if (timer) clearTimeout(timer);
        return resolve("{}");
      }
      csInterface.evalScript(script, (res) => {
        if (timer) clearTimeout(timer);
        resolve(res);
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      reject(err);
    }
  });
}

async function renderCaptionBatches({
  evalJSX,
  allSegments,
  mogrtPath,
  videoTrackIdx,
  fontName,
  posMode,
  isDualLine,
  textScale,
  batchSize = 20,
  onProgress,
  signal
}) {
  let totalInserted = 0;
  const numBatches = Math.ceil(allSegments.length / batchSize);

  for (let b = 0; b < numBatches; b++) {
    if (signal && signal.aborted) {
      const abortErr = new Error("Render cancelled by user.");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    const batchSegments = allSegments.slice(b * batchSize, (b + 1) * batchSize);
    const startIdx = b * batchSize + 1;
    const endIdx = Math.min((b + 1) * batchSize, allSegments.length);
    if (typeof onProgress === "function") {
      onProgress({ startIdx, endIdx, total: allSegments.length, totalInserted });
    }

    const payloadObject = {
      mogrtPath,
      videoTrackIndex: videoTrackIdx,
      fontName,
      posMode,
      isDualLine,
      textScale,
      segments: batchSegments
    };

    const payloadPath = writePayloadFile(payloadObject);
    let rawRes = "";
    const adaptiveTimeout = Math.max(60000, batchSegments.length * 8000);
    try {
      rawRes = await evalJSX(`bisikInjectFromFile(${jsxStringLiteral(payloadPath)})`, adaptiveTimeout);
    } finally {
      removePayloadFile(payloadPath);
    }

    if (!rawRes || rawRes === "EvalScript error.") {
      throw new Error("Premiere Pro ExtendScript error saat injeksi MOGRT. Pastikan timeline terbuka dan tidak terkunci.");
    }

    let res;
    try {
      res = JSON.parse(rawRes);
    } catch (_) {
      throw new Error(`Respons Premiere Pro tidak valid: ${rawRes.slice(0, 60)}`);
    }
    if (res.error) {
      throw new Error(res.error);
    }
    totalInserted += (res.inserted || 0);

    if (b < numBatches - 1) {
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  return totalInserted;
}

module.exports = {
  jsxStringLiteral,
  writePayloadFile,
  removePayloadFile,
  evalJSXWithBridge,
  renderCaptionBatches
};
