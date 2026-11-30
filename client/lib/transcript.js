// client/lib/transcript.js
// Timecode math, WAV header parsing, token reconstruction, chunking, QC, and formatting helpers

const fs = require("fs");

const ADOBE_TICKS_PER_SECOND = 254016000000;
const MIN_CLIP_DURATION_SEC = 0.83;

function formatTime(sec) {
  if (isNaN(sec) || sec < 0) return "00:00.0";
  const tenths = Math.round(Number(sec) * 10);
  const m = Math.floor(tenths / 600);
  const s = (tenths % 600) / 10;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

function formatSrtTime(seconds) {
  const totalMs = Math.max(0, Math.round(Number(seconds) * 1000) || 0);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

function parseSrtTime(timeStr) {
  const parts = timeStr.trim().replace(",", ".").split(":");
  if (parts.length !== 3) return 0;
  return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
}

function formatTimecodeFrames(totalFrames, nominalFps, sep = ":") {
  const pad = (n) => String(n).padStart(2, "0");
  const frames = totalFrames % nominalFps;
  const totalSeconds = Math.floor(totalFrames / nominalFps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}${sep}${pad(frames)}`;
}

function secondsToTimecode(seconds, fps = 25) {
  const safeSec = Math.max(0, Number(seconds) || 0);

  // Drop-frame timecode for 29.97 (30000/1001) and 59.94 (60000/1001)
  if (Math.abs(fps - 29.97) < 0.05 || Math.abs(fps - 59.94) < 0.05) {
    const is60 = Math.abs(fps - 59.94) < 0.05;
    const nominalFps = is60 ? 60 : 30;
    const dropFrames = is60 ? 4 : 2;
    const exactRate = is60 ? (60000 / 1001) : (30000 / 1001);
    const totalFrames = Math.round(safeSec * exactRate);
    const framesPer10Min = nominalFps * 60 * 10 - dropFrames * 9;
    const framesPerMin = nominalFps * 60 - dropFrames;
    const d = Math.floor(totalFrames / framesPer10Min);
    const m = totalFrames % framesPer10Min;
    const adjusted = totalFrames + dropFrames * 9 * d + (m > dropFrames ? dropFrames * Math.floor((m - dropFrames) / framesPerMin) : 0);
    return formatTimecodeFrames(adjusted, nominalFps, ";");
  }

  // Exact 23.976 (24000/1001) non-drop-frame timecode
  if (Math.abs(fps - 23.976) < 0.05) {
    return formatTimecodeFrames(Math.round(safeSec * (24000 / 1001)), 24, ":");
  }

  const nominalFps = Math.max(1, Math.round(fps));
  return formatTimecodeFrames(Math.round(safeSec * nominalFps), nominalFps, ":");
}

function timecodeToSeconds(tcString, fps = 25) {
  if (typeof tcString !== "string") return 0;
  const parts = tcString.trim().split(":").map((n) => parseInt(n, 10) || 0);
  if (parts.length !== 4) return 0;
  const [hh, mm, ss, ff] = parts;
  const nominalFps = Math.max(1, Math.round(fps));
  return Number((hh * 3600 + mm * 60 + ss + ff / nominalFps).toFixed(4));
}

function secondsToQuantizedTicks(seconds, fpsOrTicksPerFrame = 25) {
  const sec = Math.max(0, Number(seconds) || 0);
  let ticksPerFrame;
  if (fpsOrTicksPerFrame > 1000) {
    ticksPerFrame = fpsOrTicksPerFrame;
  } else {
    const fps = Math.max(1, Number(fpsOrTicksPerFrame) || 25);
    ticksPerFrame = Math.round(ADOBE_TICKS_PER_SECOND / fps);
  }
  const rawTicks = sec * ADOBE_TICKS_PER_SECOND;
  const frameIndex = Math.round(rawTicks / ticksPerFrame);
  return String(Math.round(frameIndex * ticksPerFrame));
}

function ticksToSeconds(ticksValue) {
  const ticks = Number(ticksValue) || 0;
  return Number((ticks / ADOBE_TICKS_PER_SECOND).toFixed(6));
}

function hexToNormalizedFloatRgb(hex) {
  const clean = (hex || "#FFC400").replace("#", "");
  const num = parseInt(clean, 16);
  const r = Number((((num >> 16) & 255) / 255).toFixed(3));
  const g = Number((((num >> 8) & 255) / 255).toFixed(3));
  const b = Number(((num & 255) / 255).toFixed(3));
  return [r, g, b];
}

const INDONESIAN_NOMINAL_UNITS = new Set([
  "ribu", "juta", "miliar", "milyar", "triliun", "persen"
]);

function autoDetectKeyword(word) {
  const raw = String(word || "").trim();
  if (!raw) return false;
  if (/(\d|%|\$|€|£|¥)/.test(raw)) return true;
  if (/^(rp\.?\d*|idr|usd)\b/i.test(raw)) return true;
  const cleanAlpha = raw.toLowerCase().replace(/[^a-z]/g, "");
  return INDONESIAN_NOMINAL_UNITS.has(cleanAlpha);
}

function readWavDurationSec(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(12);
    fs.readSync(fd, header, 0, 12, 0);

    if (header.toString("ascii", 0, 4) !== "RIFF" || header.toString("ascii", 8, 12) !== "WAVE") {
      fs.closeSync(fd);
      const st = fs.statSync(filePath);
      return Math.max(0.01, (st.size - 44) / 32000);
    }

    let byteRate = 32000;
    let dataSize = 0;
    let offset = 12;
    const chunkHeader = Buffer.alloc(8);
    const fileStat = fs.statSync(filePath);

    while (offset + 8 <= fileStat.size) {
      fs.readSync(fd, chunkHeader, 0, 8, offset);
      const chunkId = chunkHeader.toString("ascii", 0, 4);
      const chunkSize = chunkHeader.readUInt32LE(4);

      if (chunkId === "fmt ") {
        const fmtBuf = Buffer.alloc(16);
        fs.readSync(fd, fmtBuf, 0, Math.min(16, chunkSize), offset + 8);
        const channels = fmtBuf.readUInt16LE(2);
        const sampleRate = fmtBuf.readUInt32LE(4);
        byteRate = fmtBuf.readUInt32LE(8);
        if (!byteRate || byteRate === 0) {
          const bitsPerSample = fmtBuf.length >= 16 ? fmtBuf.readUInt16LE(14) : 16;
          byteRate = sampleRate * channels * (bitsPerSample / 8);
        }
      } else if (chunkId === "data") {
        dataSize = chunkSize;
        break;
      }

      const paddedSize = chunkSize + (chunkSize % 2);
      offset += 8 + paddedSize;
    }

    fs.closeSync(fd);

    if (dataSize > 0 && byteRate > 0) {
      return Number((dataSize / byteRate).toFixed(6));
    }
    return Math.max(0.01, (fileStat.size - 44) / Math.max(1, byteRate));
  } catch (err) {
    try {
      const st = fs.statSync(filePath);
      return Math.max(0.01, (st.size - 44) / 32000);
    } catch (e) {
      return 0.05;
    }
  }
}

function mapMasterToTimeline(zones, startSec, endSec) {
  if (!Array.isArray(zones) || zones.length === 0) return null;
  const mid = (startSec + endSec) / 2;
  const z = zones.find((zz) => mid >= zz.masterStart && mid < zz.masterEnd);
  if (!z || z.kind === "silence") return null;

  const ratio = Number(z.speedRatio) || 1.0;
  const map = (t) => z.timelineStart + (t - z.masterStart) / ratio;
  const s = map(startSec);
  const e = Math.min(map(endSec), z.timelineEnd);
  return {
    start: Number(s.toFixed(3)),
    end: Number(Math.max(e, s).toFixed(3))
  };
}

function splitWordAtSpaces(wordObj) {
  if (!wordObj || !wordObj.text) return [wordObj];
  const parts = wordObj.text.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return [wordObj];

  const totalChars = parts.reduce((sum, p) => sum + p.length, 0);
  const totalDur = Math.max(0.05, wordObj.end - wordObj.start);
  const result = [];
  let curStart = wordObj.start;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const frac = totalChars > 0 ? (part.length / totalChars) : (1 / parts.length);
    const dur = totalDur * frac;
    const curEnd = (i === parts.length - 1) ? wordObj.end : (curStart + dur);
    result.push({
      text: part,
      start: Number(curStart.toFixed(3)),
      end: Number(Math.max(curEnd, curStart + 0.05).toFixed(3)),
      isKeyword: autoDetectKeyword(part),
      forceBreak: (i === parts.length - 1) ? (wordObj.forceBreak || /[.?!]$/.test(part)) : false
    });
    curStart = curEnd;
  }
  return result;
}

function reconstructFullWords(tokens) {
  const words = [];
  let cur = null;

  for (const t of tokens) {
    const rawText = t.text || "";
    const trimmed = rawText.trim();
    if (!trimmed || /^(\[.*\]|\(.*\))$/.test(trimmed)) {
      if (cur) {
        words.push(cur);
        cur = null;
      }
      continue;
    }

    const startsWithSpace = /^\s/.test(rawText);
    const isPunctOnly = /^[.,!?:;\-\–\—"'«»“”‘’…]+$/.test(trimmed);

    if (!cur || (startsWithSpace && !isPunctOnly)) {
      if (cur) words.push(cur);
      cur = {
        text: trimmed,
        from: t.offsets.from,
        to: t.offsets.to
      };
    } else {
      cur.text += trimmed;
      cur.to = Math.max(cur.to, t.offsets.to);
    }
  }
  if (cur) words.push(cur);
  return words;
}

const INDONESIAN_REDUPLICATION_WHITELIST = new Set([
  "sama", "hati", "pelan", "jalan", "tiba", "jangan", "lama", "macam", "masing",
  "rata", "kira", "kadang", "benar", "betul", "sering", "banyak", "sedikit",
  "diam", "siap", "baik", "cepat", "dekat", "jauh", "pagi", "malam", "hari",
  "tahun", "bulan", "orang", "anak", "teman", "kata", "pura", "sia", "ragu",
  "malu", "takut", "main", "cari", "tanya", "lihat", "dengar", "coba", "ulang"
]);

function filterFillerWords(words, options = {}) {
  if (!Array.isArray(words) || words.length === 0) return [];

  const opts = options && typeof options === "object" ? options : {};
  const removeFillers = opts.removeFillers !== undefined ? Boolean(opts.removeFillers) : true;
  const removeStutters = opts.removeStutters !== undefined ? Boolean(opts.removeStutters) : false;
  const lang = String(opts.lang || "id").toLowerCase();

  const fillers = new Set([
    "um", "umm", "ummm", "uh", "uhh", "uhhh", "er", "erm", "ah", "ahh", "ahhh",
    "oh", "ohh", "hm", "hmm", "hmmm", "ha", "haa", "haah", "huh", "mhm",
    "em", "emm", "emmm", "ehm", "eh", "ehh", "ehhh", "eee", "ee", "anu", "nganu"
  ]);

  const isBracketNoise = (str) => /^(\[.*\]|\(.*\))$/.test((str || "").trim());
  const normalize = (str) => (str || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  const filtered = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const norm = normalize(w.text);

    if (removeFillers) {
      if (fillers.has(norm)) continue;
      if (isBracketNoise(w.text)) continue;
    }

    if (removeStutters && filtered.length > 0) {
      const prev = filtered[filtered.length - 1];
      const prevNorm = normalize(prev.text);
      if (norm && norm === prevNorm) {
        const gap = w.start - prev.end;
        const prevDur = (prev.end || 0) - (prev.start || 0);
        const curDur = (w.end || 0) - (w.start || 0);
        if (lang === "id" || lang === "auto") {
          const isWhitelisted = INDONESIAN_REDUPLICATION_WHITELIST.has(norm);
          const hasNormalDuration = prevDur >= 0.18 && curDur >= 0.18;
          const isTrueStutter = prevDur < 0.16 && curDur < 0.16 && gap >= -0.05 && gap < 0.12;
          if (!isWhitelisted && !hasNormalDuration && isTrueStutter) {
            continue;
          }
        } else if (prevDur < 0.16 && curDur < 0.16 && gap >= -0.05 && gap < 0.12) {
          continue;
        }
      }
    }

    filtered.push(w);
  }

  return filtered;
}

function validateTranscriptWords(items, maxItems = 50000) {
  if (!Array.isArray(items)) return { words: [], droppedCount: 0 };
  let droppedCount = 0;
  const valid = [];

  for (const item of items) {
    if (valid.length >= maxItems) {
      droppedCount++;
      continue;
    }
    if (!item || typeof item !== "object") {
      droppedCount++;
      continue;
    }
    const text = typeof item.text === "string" ? item.text.trim() : "";
    const start = Number(item.start);
    const end = Number(item.end);

    if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end < start || start < 0) {
      droppedCount++;
      continue;
    }

    if (/\s+/.test(text)) {
      const parts = splitWordAtSpaces({
        text,
        start,
        end,
        isKeyword: Boolean(item.isKeyword),
        forceBreak: Boolean(item.forceBreak)
      });
      parts.forEach((p) => {
        if (valid.length < maxItems) {
          valid.push({
            text: p.text,
            start: Number(p.start.toFixed(3)),
            end: Number(p.end.toFixed(3)),
            isKeyword: Boolean(p.isKeyword),
            forceBreak: Boolean(p.forceBreak)
          });
        } else {
          droppedCount++;
        }
      });
    } else {
      valid.push({
        text,
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        isKeyword: Boolean(item.isKeyword),
        forceBreak: Boolean(item.forceBreak)
      });
    }
  }

  valid.sort((a, b) => a.start - b.start);
  return { words: valid, droppedCount };
}

function findActiveWordIndex(words, currentSec) {
  if (!words || words.length === 0) return -1;
  let low = 0, high = words.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const w = words[mid];
    const s = w.start - 0.05;
    const e = w.end + 0.08;
    if (currentSec >= s && currentSec <= e) {
      return mid;
    } else if (currentSec < s) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return -1;
}

let textMeasureCanvas = null;
function measureWordInputWidth(text) {
  const str = String(text || "");
  const baseSafe = Math.max(38, Math.ceil(str.length * 10) + 26);
  if (typeof document === "undefined") {
    return baseSafe;
  }
  if (!textMeasureCanvas) {
    textMeasureCanvas = document.createElement("canvas");
  }
  const ctx = textMeasureCanvas.getContext("2d");
  if (ctx) {
    ctx.font = "600 13px adobe-clean, 'Adobe Clean', 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif";
    const textWidth = ctx.measureText(str).width;
    return Math.max(baseSafe, Math.ceil(textWidth) + 28);
  }
  return baseSafe;
}

function buildWordChunks(customWords, customOptions = {}) {
  const sourceWords = customWords || [];

  const validWords = [];
  for (let idx = 0; idx < sourceWords.length; idx++) {
    const w = sourceWords[idx];
    if (!w || !w.text || !w.text.trim()) continue;
    const trimmed = w.text.trim();
    if (/\s+/.test(trimmed)) {
      const parts = splitWordAtSpaces(w);
      validWords.push(...parts);
    } else {
      validWords.push(w);
    }
  }

  const docEl = (id) => (typeof document !== "undefined" && document.getElementById ? document.getElementById(id) : null);

  const styleId = customOptions.style !== undefined
    ? String(customOptions.style)
    : (docEl("styleSelect") ? docEl("styleSelect").value : "");
  const isCleanCut = styleId.includes("clean-cut");

  const userDualLine = customOptions.isDualLine !== undefined
    ? customOptions.isDualLine
    : (docEl("chkDualLine") ? docEl("chkDualLine").checked : false);

  const maxCpl = customOptions.maxCpl || (customOptions.isPortrait ? 24 : 34);

  const uiWords = docEl("wordsPerClip")
    ? parseInt(docEl("wordsPerClip").value, 10) || 0
    : 0;

  let wordsMax;
  if (customOptions.wordsMax !== undefined) {
    wordsMax = customOptions.wordsMax;
  } else if (isCleanCut) {
    wordsMax = (uiWords && uiWords !== 5) ? uiWords : 12;
  } else if (uiWords > 0) {
    wordsMax = uiWords;
  } else {
    wordsMax = 5;
  }

  const maxDuration = customOptions.maxDuration || (isCleanCut ? 5.0 : 3.2);

  function formatWordsLine(wList) {
    return wList.map((w) => (w.text ? w.text.trim() : "")).join(" ");
  }

  function splitIntoTwoBalancedLines(wList) {
    if (wList.length <= 1) return [wList];
    let bestIndex = 1;
    let minScore = Infinity;
    for (let k = 1; k < wList.length; k++) {
      const line1 = formatWordsLine(wList.slice(0, k));
      const line2 = formatWordsLine(wList.slice(k));
      let penalty = 0;
      if (line1.length > maxCpl) penalty += (line1.length - maxCpl) * 50;
      if (line2.length > maxCpl) penalty += (line2.length - maxCpl) * 50;
      const endsWithComma = /[,;:]$/.test(wList[k - 1].text);
      if (endsWithComma) penalty -= 15;
      const score = Math.abs(line1.length - line2.length) + penalty;
      if (score < minScore) {
        minScore = score;
        bestIndex = k;
      }
    }
    return [wList.slice(0, bestIndex), wList.slice(bestIndex)];
  }

  function pushChunk(chunkWords) {
    if (!chunkWords || chunkWords.length === 0) return;
    const fullText = formatWordsLine(chunkWords);
    const shouldDualLine = userDualLine || (fullText.length > maxCpl) || (isCleanCut && (fullText.length > maxCpl || chunkWords.length >= 7));
    if (shouldDualLine && chunkWords.length >= 2) {
      chunks.push({
        words: chunkWords,
        lines: splitIntoTwoBalancedLines(chunkWords)
      });
    } else {
      chunks.push({
        words: chunkWords,
        lines: [chunkWords]
      });
    }
  }

  const chunks = [];
  let currentChunk = [];

  for (let i = 0; i < validWords.length; i++) {
    const w = validWords[i];
    const prevWord = currentChunk.length > 0 ? currentChunk[currentChunk.length - 1] : null;

    if (currentChunk.length > 0) {
      const projectedWords = [...currentChunk, w];
      const projectedDuration = (w.end || w.start) - currentChunk[0].start;
      const fullText = formatWordsLine(projectedWords);
      const isSpeechPause = prevWord && (w.start - prevWord.end >= (isCleanCut ? 0.70 : 0.55));

      let exceedsCpl = false;
      const allowDual = userDualLine || isCleanCut;
      if (!allowDual) {
        exceedsCpl = fullText.length > maxCpl;
      } else {
        if (fullText.length > maxCpl * 2) {
          exceedsCpl = true;
        } else {
          const lines = splitIntoTwoBalancedLines(projectedWords);
          if (formatWordsLine(lines[0]).length > maxCpl || (lines[1] && formatWordsLine(lines[1]).length > maxCpl)) {
            exceedsCpl = true;
          }
        }
      }

      const isSentenceEnd = prevWord && /[.?!]$/.test(prevWord.text) && currentChunk.length >= 2;
      const isClauseBreak = !isCleanCut && prevWord && /[,;:]$/.test(prevWord.text) && currentChunk.length >= 3;
      const exceedsDuration = projectedDuration > maxDuration;
      const exceedsWordCount = projectedWords.length > wordsMax;

      if (exceedsWordCount || exceedsDuration || exceedsCpl || isSpeechPause || isSentenceEnd || isClauseBreak) {
        pushChunk(currentChunk);
        currentChunk = [];
      }
    }

    currentChunk.push(w);

    if (w.forceBreak) {
      pushChunk(currentChunk);
      currentChunk = [];
    }
  }

  if (currentChunk.length > 0) {
    pushChunk(currentChunk);
  }

  return chunks;
}

function analyzeTranscriptQC(customWords, customOptions) {
  const chunks = buildWordChunks(customWords, customOptions);
  let totalIssues = 0;
  const wordWarnings = new Map();

  chunks.forEach((chunk) => {
    const words = chunk.words;
    if (!words || words.length === 0) return;
    const t0 = words[0].start;
    const t1 = words[words.length - 1].end;
    const dur = Math.max(t1 - t0, MIN_CLIP_DURATION_SEC);
    const totalChars = words.reduce((acc, w) => acc + (w.text ? w.text.trim().length : 0), 0) + Math.max(0, words.length - 1);
    const cps = totalChars / dur;
    const maxCpl = Math.max(...chunk.lines.map((l) => l.map((w) => (w.text ? w.text.trim() : "")).join(" ").length));

    const isOverCPS = cps > 20.0;
    const isOverCPL = maxCpl > 38;

    if (isOverCPS || isOverCPL) {
      totalIssues++;
      words.forEach((w, idx) => {
        const isEnd = idx === words.length - 1;
        wordWarnings.set(w, { isOverCPS, isOverCPL, cps, maxCpl, isEnd });
      });
    }
  });

  return { chunks, totalIssues, wordWarnings };
}

function computeCaptionClipRange(chunkWords, nextChunkWords, prevEnd = 0, acousticLeadSec = 0.06) {
  const rawStart = Math.max(0, chunkWords[0].start - acousticLeadSec);
  const clipStartSec = Math.max(prevEnd, rawStart);
  const nextStart = (nextChunkWords && nextChunkWords[0])
    ? Math.max(0, nextChunkWords[0].start - acousticLeadSec)
    : Infinity;

  const naturalEnd = chunkWords[chunkWords.length - 1].end;
  let clipEndSec = Math.max(naturalEnd, clipStartSec + MIN_CLIP_DURATION_SEC);
  if (clipEndSec >= nextStart) {
    const gapEnd = nextStart - 0.03;
    clipEndSec = gapEnd > clipStartSec + 0.04 ? gapEnd : Math.max(clipStartSec + 0.04, nextStart);
  }
  return { clipStartSec, clipEndSec };
}

module.exports = {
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
  INDONESIAN_REDUPLICATION_WHITELIST,
  filterFillerWords,
  validateTranscriptWords,
  findActiveWordIndex,
  measureWordInputWidth,
  buildWordChunks,
  analyzeTranscriptQC,
  computeCaptionClipRange
};
