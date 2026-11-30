// client/lib/whisper.js
// Executable discovery, environment resolution, Whisper capability probing, and process lifecycle

const fs = require("fs");
const path = require("path");
const { spawn, execSync, spawnSync } = require("child_process");
const os = require("os");

function getExecutableName(baseName) {
  return process.platform === "win32" ? `${baseName}.exe` : baseName;
}

function getSystemEnvPath() {
  const isWin = process.platform === "win32";
  if (isWin) {
    const commonWinPaths = [
      "C:\\Program Files\\ffmpeg\\bin",
      "C:\\ffmpeg\\bin",
      "C:\\ProgramData\\chocolatey\\bin",
      path.join(os.homedir(), "scoop", "shims"),
      path.join(os.homedir(), "AppData", "Local", "Programs", "ffmpeg", "bin"),
      path.join(os.homedir(), "AppData", "Local", "Microsoft", "WinGet", "Links"),
      path.join(os.homedir(), ".whisper-models"),
      path.join(os.homedir(), "whisper-cpp")
    ];
    return [...commonWinPaths, process.env.PATH || ""].join(path.delimiter);
  }
  const commonMacPaths = [
    path.join(os.homedir(), "whisper-cpp"),
    path.join(os.homedir(), ".whisper-models"),
    path.join(os.homedir(), "Library", "Application Support", "bisik", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/opt/local/bin"
  ];
  return [...commonMacPaths, process.env.PATH || ""].join(path.delimiter);
}

function resolveExecutable(primaryName, fallbackNames = []) {
  const envPath = getSystemEnvPath();
  const pathDirs = envPath.split(path.delimiter).filter(Boolean);
  const candidates = [primaryName, ...fallbackNames].map(getExecutableName);

  for (const binName of candidates) {
    for (const dir of pathDirs) {
      const fullPath = path.join(dir, binName);
      try {
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          return fullPath;
        }
      } catch (e) { }
    }
  }
  return null;
}

function getSafeTempRoot() {
  const base = os.tmpdir();
  const dir = path.join(base, "bisik_scratch");
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { }
  }
  return dir;
}

function cleanupDirectorySafe(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return;
    const entries = fs.readdirSync(dirPath);
    for (const entry of entries) {
      const full = path.join(dirPath, entry);
      try {
        const st = fs.statSync(full);
        if (st.isDirectory()) cleanupDirectorySafe(full);
        else fs.unlinkSync(full);
      } catch (e) { }
    }
    fs.rmdirSync(dirPath);
  } catch (err) { }
}

function cleanOldTempDirectories() {
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const rootsToScan = [os.tmpdir(), getSafeTempRoot()];

  for (const root of rootsToScan) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root);
      for (const name of entries) {
        if (name === "bisik_scratch") continue;
        if (name.startsWith("bisik_job_") || name.startsWith("bisik_payload_") || name.startsWith("bisik_temp") || name.startsWith("bisik_")) {
          const full = path.join(root, name);
          try {
            const st = fs.statSync(full);
            if (now - st.mtimeMs > ONE_DAY_MS) {
              cleanupDirectorySafe(full);
            }
          } catch (e) { }
        }
      }
    } catch (err) { }
  }
}

function terminateProcess(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === "win32") {
      try {
        proc.kill("SIGTERM");
      } catch (e) { }
      const t = setTimeout(() => {
        try { execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: "ignore" }); } catch (_) { }
      }, 1500);
      if (t.unref) t.unref();
    } else {
      try {
        proc.kill("SIGTERM");
      } catch (e) { }
      const t = setTimeout(() => {
        try { proc.kill("SIGKILL"); } catch (_) { }
      }, 1500);
      if (t.unref) t.unref();
    }
  } catch (err) { }
}

function createJob() {
  const dir = fs.mkdtempSync(path.join(getSafeTempRoot(), "bisik_job_"));
  return { id: String(Date.now()), dir, cancelled: false, children: new Set() };
}

function cancelJob(job) {
  if (!job) return;
  job.cancelled = true;
  job.children.forEach(terminateProcess);
}

function buildChildEnv() {
  const envPath = getSystemEnvPath();
  const clean = { ...process.env };
  if (process.platform === "win32") {
    for (const key of Object.keys(clean)) {
      if (key.toLowerCase() === "path") delete clean[key];
    }
  }
  clean.PATH = envPath;
  return clean;
}

let cachedWhisperCaps = null;

function resetWhisperCapabilityCache() {
  cachedWhisperCaps = null;
}

function probeWhisperCapabilities(whisperBin, env) {
  if (cachedWhisperCaps) return cachedWhisperCaps;
  if (!whisperBin) {
    return {
      supportsNoPrints: true,
      supportsPrintProgress: true,
      supportsMaxContext: true,
      supportsEntropyThold: false,
      supportsLogprobThold: false,
      supportsSplitOnWord: true,
      supportsMaxLen: true,
      supportsOutputJsonFull: true,
      supportsSuppressNst: false,
      supportsFlashAttn: false,
      supportsVad: false,
      isWhisperCpp: true
    };
  }
  try {
    let output = "";
    const res = spawnSync(whisperBin, ["--help"], {
      env: env || process.env,
      timeout: 5000,
      windowsHide: true,
      encoding: "utf8"
    });
    if (res && res.error) {
      throw res.error;
    }
    output = (((res && res.stdout) || "") + "\n" + ((res && res.stderr) || "")).toString();

    if (!output || output.trim().length === 0) {
      throw new Error("Empty help output from whisper-cli");
    }

    cachedWhisperCaps = {
      supportsNoPrints: output.includes("-np") || output.includes("--no-prints"),
      supportsPrintProgress: output.includes("-pp") || output.includes("--print-progress"),
      supportsMaxContext: output.includes("-mc") || output.includes("--max-context"),
      supportsEntropyThold: output.includes("--entropy-thold") || output.includes("-et"),
      supportsLogprobThold: output.includes("--logprob-thold") || output.includes("-lpt"),
      supportsSplitOnWord: output.includes("-sow") || output.includes("--split-on-word"),
      supportsMaxLen: output.includes("-ml") || output.includes("--max-len"),
      supportsOutputJsonFull: output.includes("-ojf") || output.includes("--output-json-full"),
      supportsSuppressNst: output.includes("--suppress-nst"),
      supportsFlashAttn: output.includes("-fa") || output.includes("--flash-attn"),
      supportsVad: output.includes("--vad") && output.includes("--vad-model"),
      isWhisperCpp: output.includes("whisper-cli") || output.includes("usage: main") || output.includes("ggml") || output.includes("--model")
    };
    return cachedWhisperCaps;
  } catch (err) {
    // Do NOT cache transient probe failures permanently
    return {
      supportsNoPrints: true,
      supportsPrintProgress: true,
      supportsMaxContext: true,
      supportsEntropyThold: false,
      supportsLogprobThold: false,
      supportsSplitOnWord: true,
      supportsMaxLen: true,
      supportsOutputJsonFull: true,
      supportsSuppressNst: false,
      supportsFlashAttn: false,
      supportsVad: false,
      isWhisperCpp: true
    };
  }
}

function getCandidateModelDirs(extRoot) {
  return [
    path.join(os.homedir(), ".whisper-models"),
    path.join(os.homedir(), "whisper-models"),
    path.join(os.homedir(), "whisper-cpp", "models"),
    path.join(os.homedir(), "whisper-cpp"),
    path.join(os.homedir(), "Library", "Application Support", "bisik", "models"),
    path.join(os.homedir(), "AppData", "Local", "whisper-models"),
    path.join(extRoot || "", "models")
  ];
}

const MIN_VALID_MODEL_BYTES = 30 * 1024 * 1024;

function findAvailableWhisperModel(extRoot, lang = "id", overrideDirs = null) {
  const candidateDirs = Array.isArray(overrideDirs) ? overrideDirs : getCandidateModelDirs(extRoot);

  // Prioritize quality models: Turbo -> Large-v3 -> Medium -> Small -> Base -> Tiny
  const preferredFiles = [
    "ggml-large-v3-turbo.bin",
    "ggml-large-v3.bin",
    "ggml-medium.bin",
    "ggml-small.bin",
    "ggml-base.bin",
    "ggml-tiny.bin"
  ];

  for (const dir of candidateDirs) {
    for (const f of preferredFiles) {
      if (lang !== "en" && f.endsWith(".en.bin")) continue;
      const p = path.join(dir, f);
      try {
        if (fs.existsSync(p)) {
          const st = fs.statSync(p);
          if (st.isFile() && st.size >= MIN_VALID_MODEL_BYTES) return p;
        }
      } catch (e) { }
    }
  }

  for (const dir of candidateDirs) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        const entries = fs.readdirSync(dir);
        const binFile = entries.find((e) => {
          if (!e.startsWith("ggml-") || !e.endsWith(".bin")) return false;
          if (e.includes("silero")) return false;
          if (lang !== "en" && e.endsWith(".en.bin")) return false;
          try {
            const st = fs.statSync(path.join(dir, e));
            return st.isFile() && st.size >= MIN_VALID_MODEL_BYTES;
          } catch (_) {
            return false;
          }
        });
        if (binFile) return path.join(dir, binFile);
      }
    } catch (e) { }
  }

  return null;
}

function findAvailableVadModel(extRoot) {
  const candidateDirs = getCandidateModelDirs(extRoot);
  for (const dir of candidateDirs) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        const entries = fs.readdirSync(dir);
        const vadFile = entries.find((e) => e.endsWith(".bin") && e.toLowerCase().includes("silero"));
        if (vadFile) return path.join(dir, vadFile);
      }
    } catch (e) { }
  }
  return null;
}

function runAsyncProcess(cmd, args, opts = {}) {
  const options = (opts && opts.PATH) ? { env: opts } : (opts || {});
  return new Promise((resolve, reject) => {
    try {
      const child = spawn(cmd, args, {
        env: options.env || process.env,
        cwd: options.cwd,
        windowsHide: true,
        stdio: ["ignore", "ignore", "pipe"]
      });
      if (options.job && options.job.children) {
        options.job.children.add(child);
      }
      let tail = "";
      let stderrRemainder = "";
      child.stderr.on("data", (d) => {
        const s = d.toString();
        tail = (tail + s).slice(-8192);
        if (options.onStderr) {
          options.onStderr(s);
        }
        if (options.onProgress) {
          const streamText = stderrRemainder + s;
          const matches = [...streamText.matchAll(/progress\s*=\s*(\d+)%/g)];
          matches.forEach((m) => {
            const pct = parseInt(m[1], 10);
            if (!isNaN(pct)) options.onProgress(pct);
          });
          stderrRemainder = streamText.slice(-64);
        }
      });
      child.on("error", (err) => {
        if (options.job && options.job.children) options.job.children.delete(child);
        reject(err);
      });
      child.on("close", (code) => {
        if (options.job && options.job.children) options.job.children.delete(child);
        if (options.job && options.job.cancelled) return reject(new Error("Transcription cancelled by user."));
        if (code === 0) resolve();
        else reject(new Error(tail.trim() || `${cmd} exited with code ${code}`));
      });
    } catch (e) {
      reject(e);
    }
  });
}

module.exports = {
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
};
