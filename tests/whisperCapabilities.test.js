const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {
  probeWhisperCapabilities,
  resetWhisperCapabilityCache,
  findAvailableWhisperModel,
  formatHumanError
} = require("../client/main.js");
const {
  buildWhisperArgs,
  mapWhisperJsonToWords
} = require("../client/services/transcribePipeline.js");

describe("Whisper Capabilities Probing & Flag Detection", () => {
  test("probeWhisperCapabilities returns valid object with required flags", () => {
    resetWhisperCapabilityCache();
    assert.equal(typeof probeWhisperCapabilities, "function");
    // Run with system whisper-cli if available, or fallback
    const caps = probeWhisperCapabilities("whisper-cli");
    assert.ok(typeof caps === "object" && caps !== null);
    assert.equal(typeof caps.supportsMaxLen, "boolean");
    assert.equal(typeof caps.supportsSplitOnWord, "boolean");
    assert.equal(typeof caps.supportsMaxContext, "boolean");
    assert.equal(typeof caps.supportsOutputJsonFull, "boolean");
    assert.equal(typeof caps.supportsFlashAttn, "boolean");
    assert.equal(typeof caps.supportsVad, "boolean");
    assert.equal(typeof caps.isWhisperCpp, "boolean");
  });

  test("handles non-existent binary safely without caching transient failure permanently", () => {
    resetWhisperCapabilityCache();
    const caps = probeWhisperCapabilities("non_existent_binary_xyz_123");
    assert.ok(typeof caps === "object" && caps !== null);
    assert.equal(caps.supportsMaxLen, true, "Fallback caps must be safe defaults");
    assert.equal(caps.supportsSplitOnWord, true);
  });

  test("findAvailableWhisperModel rejects truncated 1 KB dummy .bin files", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bisik_model_test_"));
    try {
      const dummyPath = path.join(tmpDir, "ggml-base.bin");
      fs.writeFileSync(dummyPath, Buffer.alloc(1024, 0));
      const found = findAvailableWhisperModel("", "id", [tmpDir]);
      assert.equal(found, null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("formatHumanError classifies ENOENT by spawn target vs missing media/model file", () => {
    const whisperMsg = formatHumanError(new Error("spawn whisper-cli ENOENT"));
    assert.ok(whisperMsg.includes("Whisper CLI"), `Unexpected message: ${whisperMsg}`);

    const ffmpegMsg = formatHumanError(new Error("spawn ffmpeg ENOENT"));
    assert.ok(ffmpegMsg.includes("FFmpeg"), `Unexpected message: ${ffmpegMsg}`);

    const fileMsg = formatHumanError(new Error("ENOENT: no such file or directory, open '/tmp/audio.wav'"));
    assert.ok(!fileMsg.includes("Whisper"), `Generic ENOENT must not claim Whisper missing: ${fileMsg}`);
    assert.ok(fileMsg.toLowerCase().includes("not found"));
  });

  test("buildWhisperArgs omits Silero VAD unless vadModelPath is explicitly passed", () => {
    const caps = {
      supportsOutputJsonFull: true,
      supportsSplitOnWord: true,
      supportsMaxLen: true,
      supportsNoPrints: true,
      supportsPrintProgress: true,
      supportsMaxContext: true,
      supportsEntropyThold: true,
      supportsLogprobThold: true,
      supportsSuppressNst: true,
      supportsFlashAttn: true,
      supportsVad: true
    };
    const defaultArgs = buildWhisperArgs({
      threadCount: 4,
      modelPath: "/models/ggml-large-v3-turbo.bin",
      wavPath: "/tmp/master.wav",
      lang: "auto",
      jsonOutPrefix: "/tmp/out",
      caps
    });
    assert.ok(!defaultArgs.includes("--vad"), "Default full-spectrum args must not force --vad");
    assert.ok(!defaultArgs.includes("-vm"));

    const vadArgs = buildWhisperArgs({
      threadCount: 4,
      modelPath: "/models/ggml-large-v3-turbo.bin",
      wavPath: "/tmp/master.wav",
      lang: "auto",
      jsonOutPrefix: "/tmp/out",
      caps,
      vadModelPath: "/models/ggml-silero-v5.1.2.bin"
    });
    assert.ok(vadArgs.includes("--vad"));
    assert.ok(vadArgs.includes("-vm"));
    assert.ok(vadArgs.includes("/models/ggml-silero-v5.1.2.bin"));
  });

  test("mapWhisperJsonToWords maps token offsets safely and returns [] when VAD skips all segments", () => {
    const zones = [{ kind: "clip", masterStart: 0, masterEnd: 10, timelineStart: 0, timelineEnd: 10, speedRatio: 1.0 }];
    assert.deepEqual(mapWhisperJsonToWords({ transcription: [] }, zones), []);

    const words = mapWhisperJsonToWords({
      transcription: [
        {
          tokens: [
            { text: " Love,", offsets: { from: 700, to: 1500 } },
            { text: " closer", offsets: { from: 1500, to: 2100 } }
          ]
        }
      ]
    }, zones);
    assert.equal(words.length, 2);
    assert.equal(words[0].text, "Love,");
    assert.equal(words[1].text, "closer");
  });
});

