// client/services/transcribePipeline.js
// FFmpeg WAV extraction (single-track & multi-track amix) + Whisper CLI inference

const fs = require("fs");
const path = require("path");
const os = require("os");

const {
  readWavDurationSec,
  mapMasterToTimeline,
  splitWordAtSpaces,
  reconstructFullWords,
  autoDetectKeyword
} = require("../lib/transcript.js");

const {
  resolveExecutable,
  createJob,
  buildChildEnv,
  probeWhisperCapabilities,
  findAvailableWhisperModel,
  findAvailableVadModel,
  runAsyncProcess
} = require("../lib/whisper.js");

async function runWithConcurrency(items, limit, job, worker) {
  let nextIdx = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      if (job && job.cancelled) throw new Error("Transcription cancelled by user.");
      const i = nextIdx++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

function mergeClipWindows(clips) {
  const sorted = [...clips].sort((a, b) => a.timelineStart - b.timelineStart);
  const windows = [];
  for (const clip of sorted) {
    const last = windows[windows.length - 1];
    if (!last || clip.timelineStart > last.end + 0.02) {
      windows.push({ start: clip.timelineStart, end: clip.timelineEnd, items: [clip] });
    } else {
      last.end = Math.max(last.end, clip.timelineEnd);
      last.items.push(clip);
    }
  }
  return windows;
}

function buildWhisperArgs({
  threadCount,
  modelPath,
  wavPath,
  lang,
  jsonOutPrefix,
  caps,
  vadModelPath = null
}) {
  const args = [
    "-t", String(threadCount),
    "-m", modelPath,
    "-f", wavPath,
    "-l", lang,
    caps.supportsOutputJsonFull ? "-ojf" : "-oj",
    "-of", jsonOutPrefix
  ];

  if (caps.supportsSplitOnWord) args.push("-sow");
  if (caps.supportsMaxLen) args.push("-ml", "1");
  if (caps.supportsNoPrints) args.push("-np");
  if (caps.supportsPrintProgress) args.push("-pp");
  if (caps.supportsMaxContext) args.push("-mc", "0");
  if (caps.supportsEntropyThold) args.push("--entropy-thold", "2.4");
  if (caps.supportsLogprobThold) args.push("--logprob-thold", "-1.0");
  if (caps.supportsSuppressNst) args.push("--suppress-nst");
  if (caps.supportsFlashAttn) args.push("-fa");

  if (vadModelPath) {
    args.push("--vad", "-vm", vadModelPath);
  }

  return args;
}

function mapWhisperJsonToWords(whisperJson, zones) {
  const rawTokens = [];
  if (whisperJson && Array.isArray(whisperJson.transcription)) {
    for (const seg of whisperJson.transcription) {
      if (Array.isArray(seg.tokens) && seg.tokens.length > 0) {
        rawTokens.push(...seg.tokens);
      } else if (seg.text && seg.offsets) {
        const segText = seg.text.trim();
        const wordsInSeg = segText.split(/\s+/).filter(Boolean);
        if (wordsInSeg.length > 1) {
          const segStart = seg.offsets.from;
          const segEnd = seg.offsets.to;
          const segDur = Math.max(100, segEnd - segStart);
          const totalChars = wordsInSeg.reduce((sum, w) => sum + w.length, 0);
          let curFrom = segStart;
          for (let wi = 0; wi < wordsInSeg.length; wi++) {
            const wStr = wordsInSeg[wi];
            const frac = totalChars > 0 ? (wStr.length / totalChars) : (1 / wordsInSeg.length);
            const wDur = segDur * frac;
            const curTo = (wi === wordsInSeg.length - 1) ? segEnd : Math.round(curFrom + wDur);
            rawTokens.push({ text: " " + wStr, offsets: { from: curFrom, to: curTo } });
            curFrom = curTo;
          }
        } else {
          rawTokens.push({ text: seg.text, offsets: seg.offsets });
        }
      }
    }
  }

  const reconstructed = reconstructFullWords(rawTokens.length > 0 ? rawTokens : ((whisperJson && whisperJson.transcription) || []));
  const singleTokens = [];
  for (const item of reconstructed) {
    const trimmed = (item.text || "").trim();
    const fromMs = (typeof item.from === "number") ? item.from : ((item.offsets && typeof item.offsets.from === "number") ? item.offsets.from : 0);
    const toMs = (typeof item.to === "number") ? item.to : ((item.offsets && typeof item.offsets.to === "number") ? item.offsets.to : fromMs + 200);
    if (/\s+/.test(trimmed)) {
      const parts = splitWordAtSpaces({ text: trimmed, start: fromMs / 1000, end: toMs / 1000 });
      parts.forEach((p) => {
        singleTokens.push({ text: p.text, from: Math.round(p.start * 1000), to: Math.round(p.end * 1000) });
      });
    } else {
      singleTokens.push({ text: trimmed, from: fromMs, to: toMs });
    }
  }

  const mappedWords = [];
  singleTokens.forEach((token) => {
    const cleanWord = token.text.trim();
    const mapped = mapMasterToTimeline(zones, token.from / 1000, token.to / 1000);
    if (!mapped) return;
    if (cleanWord.length > 0 && mapped.end > mapped.start) {
      mappedWords.push({
        text: cleanWord,
        start: mapped.start,
        end: Math.max(mapped.end, mapped.start + 0.16),
        isKeyword: autoDetectKeyword(cleanWord),
        forceBreak: /[.?!]$/.test(cleanWord)
      });
    }
  });

  return mappedWords;
}

async function runTranscriptionPipeline({
  evalJSX,
  trackIdx,
  lang,
  rangeMode,
  extRoot,
  useVad = false,
  onJobCreated,
  onSequenceCaptured,
  onStatus,
  onProgress
}) {
  let job = null;

  try {
    try {
      const rawSeq = await evalJSX("bisikGetActiveSequenceId()");
      const seqData = JSON.parse(rawSeq);
      if (seqData && seqData.sequenceId && typeof onSequenceCaptured === "function") {
        onSequenceCaptured(seqData.sequenceId);
      }
    } catch (_) { }

    job = createJob();
    if (typeof onJobCreated === "function") onJobCreated(job);

    if (onStatus) onStatus(`Extracting audio (${rangeMode})...`, "info");
    const rawClips = await evalJSX(`getTrackAudioClipsByRange(${trackIdx}, "${rangeMode}")`);
    let clipData;
    try {
      clipData = JSON.parse(rawClips);
    } catch (_) {
      throw new Error("ExtendScript error while reading timeline audio clips: " + (rawClips ? rawClips.slice(0, 80) : "empty response"));
    }
    if (clipData.error) throw new Error(clipData.error);
    if (!clipData.clips || clipData.clips.length === 0) {
      throw new Error("No audio clips found on selected track in this range.");
    }

    const childEnv = buildChildEnv();
    const ffmpegBin = resolveExecutable("ffmpeg");
    const whisperBin = resolveExecutable("whisper-cli", ["whisper-cpp"]);

    if (!ffmpegBin || !fs.existsSync(ffmpegBin)) {
      const installCmd = process.platform === "win32" ? "winget install Gyan.FFmpeg" : "brew install ffmpeg";
      throw new Error(`FFmpeg not found. Please install via '${installCmd}' or run the AI setup script.`);
    }
    if (!whisperBin || !fs.existsSync(whisperBin)) {
      const installCmd = process.platform === "win32" ? "winget install whisper.cpp" : "brew install whisper-cpp";
      throw new Error(`Whisper CLI not found. Please install via '${installCmd}' or run the AI setup script.`);
    }

    const modelPath = findAvailableWhisperModel(extRoot, lang);
    if (!modelPath) {
      const expectedDir = path.join(os.homedir(), ".whisper-models");
      throw new Error(`Whisper model missing. Run the AI setup script or place a ggml model into ${expectedDir}`);
    }

    const modelShortName = path.basename(modelPath, ".bin").replace(/^ggml-/, "").toUpperCase();
    const totalClips = clipData.clips.length;
    clipData.clips.sort((a, b) => a.timelineStart - b.timelineStart);

    // Extract each clip to 16kHz mono PCM WAV with bounded concurrency (4 workers)
    let completedClips = 0;
    if (onStatus) onStatus(`Converting ${totalClips} clip(s) to WAV via FFmpeg...`);
    const clipWavPaths = await runWithConcurrency(clipData.clips, 4, job, async (clip, i) => {
      const wavPath = path.join(job.dir, `clip_${i}.wav`);
      const duration = Math.max(0.05, clip.outPoint - clip.inPoint).toFixed(3);
      await runAsyncProcess(
        ffmpegBin,
        [
          "-hide_banner", "-nostats", "-loglevel", "error", "-y",
          "-accurate_seek",
          "-ss", String(clip.inPoint),
          "-i", clip.mediaPath,
          "-t", duration,
          "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le",
          wavPath
        ],
        { env: childEnv, job }
      );
      completedClips++;
      const convPct = Math.round((completedClips / totalClips) * 40);
      if (onProgress) onProgress(convPct, `${convPct}% Converting WAV [${completedClips}/${totalClips}]...`);
      return wavPath;
    });

    if (job.cancelled) throw new Error("Transcription cancelled by user.");

    // Check if clips come from multiple tracks (multi-track mix mode)
    const distinctTracks = new Set(clipData.clips.map((c) => (c.trackIndex !== undefined ? c.trackIndex : 0)));
    const useMultiTrackMix = (Number(trackIdx) === -1 && distinctTracks.size > 1);

    const concatFiles = [];
    const zones = [];
    let cursor = 0;
    const SILENCE_CAP_SEC = 2.0;
    const cappedSilencePath = path.join(job.dir, "silence_cap.wav");

    async function ensureCappedSilence() {
      if (!fs.existsSync(cappedSilencePath)) {
        await runAsyncProcess(
          ffmpegBin,
          [
            "-hide_banner", "-nostats", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono",
            "-t", SILENCE_CAP_SEC.toFixed(3),
            "-c:a", "pcm_s16le",
            cappedSilencePath
          ],
          { env: childEnv, job }
        );
      }
      return cappedSilencePath;
    }

    async function appendSilenceGap(gapIdx, prevEnd, gap) {
      const silDur = Math.min(gap, SILENCE_CAP_SEC);
      let gapWavPath;
      if (silDur >= SILENCE_CAP_SEC) {
        gapWavPath = await ensureCappedSilence();
      } else {
        gapWavPath = path.join(job.dir, `gap_${gapIdx}.wav`);
        await runAsyncProcess(
          ffmpegBin,
          [
            "-hide_banner", "-nostats", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono",
            "-t", silDur.toFixed(3),
            "-c:a", "pcm_s16le",
            gapWavPath
          ],
          { env: childEnv, job }
        );
      }
      const actualSilDur = readWavDurationSec(gapWavPath);
      zones.push({
        kind: "silence",
        masterStart: cursor,
        masterEnd: cursor + actualSilDur,
        timelineStart: prevEnd,
        timelineEnd: prevEnd + gap,
        speedRatio: 1.0
      });
      cursor += actualSilDur;
      concatFiles.push(gapWavPath);
    }

    if (useMultiTrackMix) {
      const clipPathMap = new Map(clipData.clips.map((c, idx) => [c, clipWavPaths[idx]]));
      const windows = mergeClipWindows(clipData.clips);

      for (let w = 0; w < windows.length; w++) {
        if (job.cancelled) throw new Error("Transcription cancelled by user.");
        const win = windows[w];
        let winWavPath;
        let zoneRatio = 1.0;

        if (win.items.length === 1) {
          const single = win.items[0];
          winWavPath = clipPathMap.get(single);
          zoneRatio = Number(single.speedRatio) || 1.0;
        } else {
          winWavPath = path.join(job.dir, `mix_${w}.wav`);
          const ffArgs = ["-hide_banner", "-nostats", "-loglevel", "error", "-y"];
          const filters = [];
          const mixLabels = [];
          win.items.forEach((item, idx) => {
            ffArgs.push("-i", clipPathMap.get(item));
            const delayMs = Math.max(0, Math.round((item.timelineStart - win.start) * 1000));
            const lbl = `a${idx}`;
            filters.push(delayMs > 0 ? `[${idx}:a]adelay=${delayMs}:all=1[${lbl}]` : `[${idx}:a]anull[${lbl}]`);
            mixLabels.push(`[${lbl}]`);
          });
          filters.push(`${mixLabels.join("")}amix=inputs=${win.items.length}:duration=longest:normalize=0[aout]`);
          ffArgs.push("-filter_complex", filters.join(";"), "-map", "[aout]", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", winWavPath);
          await runAsyncProcess(ffmpegBin, ffArgs, { env: childEnv, job });
        }

        const winDur = readWavDurationSec(winWavPath);
        zones.push({
          kind: "clip",
          masterStart: cursor,
          masterEnd: cursor + winDur,
          timelineStart: win.start,
          timelineEnd: win.end,
          speedRatio: zoneRatio
        });
        cursor += winDur;
        concatFiles.push(winWavPath);

        if (w < windows.length - 1) {
          const gap = windows[w + 1].start - win.end;
          if (gap > 0.05) {
            await appendSilenceGap(w, win.end, gap);
          }
        }
      }
    } else {
      for (let i = 0; i < totalClips; i++) {
        if (job.cancelled) throw new Error("Transcription cancelled by user.");
        const clip = clipData.clips[i];
        const wavPath = clipWavPaths[i];
        const wavDur = readWavDurationSec(wavPath);
        const effectiveRatio = Number(clip.speedRatio) || 1.0;
        zones.push({
          kind: "clip",
          masterStart: cursor,
          masterEnd: cursor + wavDur,
          timelineStart: clip.timelineStart,
          timelineEnd: clip.timelineEnd,
          speedRatio: effectiveRatio
        });
        cursor += wavDur;
        concatFiles.push(wavPath);

        if (i < totalClips - 1) {
          const gap = clipData.clips[i + 1].timelineStart - clip.timelineEnd;
          if (gap > 0.05) {
            await appendSilenceGap(i, clip.timelineEnd, gap);
          }
        }
      }
    }

    if (job.cancelled) throw new Error("Transcription cancelled by user.");

    let masterWavPath = concatFiles[0];
    if (concatFiles.length > 1) {
      if (onProgress) onProgress(45, "45% Consolidating sequence audio...");
      const listPath = path.join(job.dir, "concat_list.txt");
      const listContent = concatFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n");
      fs.writeFileSync(listPath, listContent, "utf8");

      masterWavPath = path.join(job.dir, "master_consolidated.wav");
      await runAsyncProcess(
        ffmpegBin,
        ["-hide_banner", "-nostats", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", masterWavPath],
        { env: childEnv, job }
      );
    }

    if (job.cancelled) throw new Error("Transcription cancelled by user.");

    if (onProgress) onProgress(50, `50% Whisper AI (${modelShortName} • ${lang.toUpperCase()})...`);
    if (onStatus) onStatus(`Transcribing full sequence via Whisper AI (${modelShortName})...`);

    const numCores = (os.cpus() && os.cpus().length) || 4;
    const threadCount = String(Math.max(1, Math.min(8, numCores - 2)));
    const jsonOutPrefix = path.join(job.dir, "transcription_master");

    const caps = probeWhisperCapabilities(whisperBin, childEnv);
    const requestedVadModelPath = (useVad && caps.supportsVad) ? findAvailableVadModel(extRoot) : null;

    const executeWhisperPass = async (vadPathForPass, suffix = "") => {
      const outPrefix = suffix ? `${jsonOutPrefix}_${suffix}` : jsonOutPrefix;
      const args = buildWhisperArgs({
        threadCount,
        modelPath,
        wavPath: masterWavPath,
        lang,
        jsonOutPrefix: outPrefix,
        caps,
        vadModelPath: vadPathForPass
      });
      await runAsyncProcess(whisperBin, args, {
        env: childEnv,
        job,
        onProgress: (pct) => {
          const mapped = 50 + Math.round((pct / 100) * 40);
          if (onProgress) onProgress(mapped, `${mapped}% Whisper AI (${modelShortName} • ${pct}%)...`);
        }
      });
      if (job.cancelled) throw new Error("Transcription cancelled by user.");
      const whisperJson = JSON.parse(fs.readFileSync(`${outPrefix}.json`, "utf8"));
      return mapWhisperJsonToWords(whisperJson, zones);
    };

    if (onProgress) onProgress(50, `50% Whisper AI (${modelShortName} • ${lang.toUpperCase()})...`);
    let mappedWords = await executeWhisperPass(requestedVadModelPath);

    // If strict Silero VAD returned 0 words (e.g., vocals over background music/singing), auto-retry full-spectrum audio
    if (requestedVadModelPath && mappedWords.length === 0) {
      if (onStatus) onStatus(`VAD found no isolated speech — retrying full-spectrum via ${modelShortName}...`, "info");
      if (onProgress) onProgress(55, `55% Retrying full audio (${modelShortName})...`);
      mappedWords = await executeWhisperPass(null, "novad");
    }

    if (job.cancelled) throw new Error("Transcription cancelled by user.");
    if (onProgress) onProgress(90, "90% Finalizing timeline timestamps...");

    return { words: mappedWords, modelShortName, job };
  } catch (err) {
    err._job = job;
    throw err;
  }
}

module.exports = {
  mergeClipWindows,
  buildWhisperArgs,
  mapWhisperJsonToWords,
  runTranscriptionPipeline
};
