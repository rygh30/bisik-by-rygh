// client/services/storage.js
// Atomic JSON persistence and user data directory resolution

const fs = require("fs");
const path = require("path");
const os = require("os");

function getUserDataDir(csInterface) {
  let baseDir = "";
  try {
    if (csInterface && csInterface.getSystemPath && typeof SystemPath !== "undefined" && SystemPath.USER_DATA) {
      baseDir = csInterface.getSystemPath(SystemPath.USER_DATA);
    }
  } catch (e) { }

  if (!baseDir) {
    if (process.platform === "darwin") {
      baseDir = path.join(os.homedir(), "Library", "Application Support");
    } else if (process.platform === "win32") {
      baseDir = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    } else {
      baseDir = os.homedir();
    }
  }

  const targetDir = path.join(baseDir, "bisik by rygh");
  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
  } catch (e) { }
  return targetDir;
}

function writeJsonAtomic(file, obj) {
  const dir = path.dirname(file);
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch (_) { }

  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  try {
    if (fs.existsSync(file)) {
      fs.copyFileSync(file, file + ".bak");
    }
  } catch (_) { }
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.writeFileSync(file, JSON.stringify(obj, null, 2), "utf8");
    try { fs.unlinkSync(tmp); } catch (_) { }
  }
}

function readJsonSafe(file, defaultValue = null, onCorruptWarn = null) {
  try {
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, "utf8");
      return JSON.parse(content);
    }
  } catch (e) {
    const bak = file + ".bak";
    try {
      if (fs.existsSync(bak)) {
        const bakContent = fs.readFileSync(bak, "utf8");
        return JSON.parse(bakContent);
      }
    } catch (_) { }
    if (typeof onCorruptWarn === "function") {
      onCorruptWarn(`Config ${path.basename(file)} was corrupted and restored to default.`);
    }
  }
  return defaultValue;
}

module.exports = {
  getUserDataDir,
  writeJsonAtomic,
  readJsonSafe
};
