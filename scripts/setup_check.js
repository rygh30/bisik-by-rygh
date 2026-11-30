#!/usr/bin/env node
/**
 * bisik by rygh — CLI System Readiness & Dependency Check
 * Runs in terminal during setup/installation on a new computer.
 */

const { checkSystemDependencies } = require("../client/setup.js");
const { resolveExecutable, findAvailableWhisperModel } = require("../client/lib/whisper.js");
const path = require("path");

const extRoot = path.resolve(__dirname, "..");
const status = checkSystemDependencies({
  resolveExecutable,
  findAvailableWhisperModel,
  extRoot
});

console.log("\n==================================================");
console.log("   bisik by rygh — System Dependency Verification ");
console.log("==================================================\n");

console.log("1. FFmpeg Audio Engine:");
if (status.ffmpeg.ready) {
  console.log(`   [✓ READY] Found at: ${status.ffmpeg.path}`);
} else {
  console.log(`   [✗ MISSING] Please install via: ${status.ffmpeg.installCmd}`);
}

console.log("\n2. Whisper AI CLI:");
if (status.whisper.ready) {
  console.log(`   [✓ READY] Found at: ${status.whisper.path}`);
} else {
  console.log(`   [✗ MISSING] Please install via: ${status.whisper.installCmd}`);
}

console.log("\n3. Whisper AI Model (GGML):");
if (status.model.ready) {
  console.log(`   [✓ READY] Found at: ${status.model.path}`);
} else {
  console.log(`   [✗ MISSING] Place ggml-base.bin into: ${status.model.targetDir}`);
  console.log("   Download URL: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin");
}

console.log("\n--------------------------------------------------");
if (status.allReady) {
  console.log("Status: ALL DEPENDENCIES READY! Extension is fully operational.\n");
  process.exit(0);
} else {
  console.log("Status: SOME DEPENDENCIES ARE MISSING. See instructions above.\n");
  process.exit(1);
}

