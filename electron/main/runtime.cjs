const { app } = require("electron");
const { join } = require("node:path");
const { homedir } = require("node:os");

// Avoid a userData directory derived from the package name.
app.setName("Sori");
let nativeError = "";

// Library data lives in a plain "Sori" directory under the platform data root.
// SORI_DATA_DIR overrides it for development and smoke checks.
function libraryDirectory() {
  if (process.env.SORI_DATA_DIR) return process.env.SORI_DATA_DIR;
  if (process.platform === "linux") {
    return join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "Sori");
  }
  return join(app.getPath("appData"), "Sori");
}

function loadNative() {
  if (app.isPackaged) {
    process.env.SORI_FFMPEG_PATH = toolPath("ffmpeg");
    process.env.SORI_FFPROBE_PATH = toolPath("ffprobe");
  }
  const addonPath = !app.isPackaged
    ? join(app.getAppPath(), "native", "sori-node.node")
    : join(process.resourcesPath, "app.asar.unpacked", "native", "sori-node.node");
  try {
    const addon = require(addonPath);
    const resources = !app.isPackaged
      ? join(app.getAppPath(), "resources", "kiwi")
      : join(process.resourcesPath, "kiwi");
    addon.init(resources);
    const dictionaries = !app.isPackaged
      ? join(app.getAppPath(), "resources", "dictionaries")
      : join(process.resourcesPath, "dictionaries");
    addon.initDictionaries(dictionaries, join(app.getPath("userData"), "dictionaries"));
    addon.initLibrary(app.getPath("userData"));
    return addon;
  } catch (error) {
    nativeError = error?.message || String(error);
    console.error("Native core is unavailable:", nativeError);
    return null;
  }
}

function nativeStartupError() {
  return nativeError;
}

function toolPath(name) {
  if (!app.isPackaged) return name;
  const directory = join(process.resourcesPath, "bin");
  if (process.platform === "darwin" && name === "ffprobe") {
    return join(directory, "ffprobe", process.arch, "ffprobe");
  }
  return join(directory, process.platform === "win32" ? `${name}.exe` : name);
}

module.exports = { libraryDirectory, loadNative, nativeStartupError, toolPath };
