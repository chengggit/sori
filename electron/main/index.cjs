const { app, BrowserWindow, protocol } = require("electron");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { libraryDirectory, loadNative } = require("./runtime.cjs");
const { servePdf, serveMedia, serveThumbnail } = require("./media.cjs");
const { applyCsp, applyYouTubeReferrer, handle } = require("./security.cjs");
const registerIpc = require("./ipc.cjs");

app.setPath("userData", libraryDirectory());
protocol.registerSchemesAsPrivileged([
  {
    scheme: "sori-thumbnail",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
  {
    scheme: "sori-pdf",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
  {
    scheme: "sori-media",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const isDev = !app.isPackaged;
const smoke = process.argv.includes("--smoke");
const smokeHash = process.env.SORI_SMOKE_HASH;
const devUrl = "http://127.0.0.1:5173/";
const indexFile = join(app.getAppPath(), "dist", "index.html");
const pageUrl = isDev ? devUrl : pathToFileURL(indexFile).href;
const native = loadNative();

function createWindow() {
  const window = new BrowserWindow({
    width: 1060,
    height: 780,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: "#141414",
    webPreferences: {
      preload: join(app.getAppPath(), "electron", "preload", "index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: true,
    },
  });
  window.removeMenu();
  require("./dictionary-scrollbars.cjs").attach(window.webContents);
  // Cross-origin embeds do not bubble pointer events to the renderer shell.
  let lastMouseActivity = 0;
  window.webContents.on("before-mouse-event", (_event, mouse) => {
    if (!["mouseMove", "mouseDown", "mouseWheel"].includes(mouse.type)) return;
    const now = Date.now();
    if (mouse.type === "mouseMove" && now - lastMouseActivity < 80) return;
    lastMouseActivity = now;
    window.webContents.send("core:event", {
      name: "player-pointer-activity",
      data: { x: mouse.x, y: mouse.y },
    });
  });
  window.webContents.on("before-input-event", (event, input) => {
    const primary = process.platform === "darwin" ? input.meta : input.control;
    if (
      input.type !== "keyDown" ||
      input.isAutoRepeat ||
      !primary ||
      !input.shift ||
      input.alt ||
      input.key.toLowerCase() !== "i"
    )
      return;
    event.preventDefault();
    window.webContents.toggleDevTools();
  });
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  if (smoke) {
    require("../../tests/smoke/desktop.cjs")(window, { app, isDev, smokeHash });
  }

  // Feature checks seed data before navigating. Only diagnostics can mount directly.
  const smokeRoute = smoke && ["bridge", "analysis"].includes(smokeHash) ? smokeHash : "";
  if (isDev) {
    window.loadURL(smokeRoute ? `${devUrl}#${smokeRoute}` : devUrl);
  } else {
    window.loadFile(indexFile, smokeRoute ? { hash: smokeRoute } : {});
  }
  return window;
}

app.whenReady().then(() => {
  protocol.handle("sori-thumbnail", serveThumbnail);
  protocol.handle("sori-pdf", servePdf);
  protocol.handle("sori-media", serveMedia);
  applyCsp(isDev);
  applyYouTubeReferrer();
  registerIpc((channel, listener) => handle(pageUrl, channel, listener), native);
  createWindow();
});

app.on("window-all-closed", () => app.quit());
