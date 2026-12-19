const { app, BrowserWindow, dialog, protocol } = require("electron");
const { join } = require("node:path");
const { APP_ORIGIN, APP_SCHEME, serveApp } = require("./app-protocol.cjs");
const { libraryDirectory, loadNative, nativeStartupError } = require("./runtime.cjs");
const { setAppOrigins, servePdf, serveMedia, serveThumbnail } = require("./media.cjs");
const { applyCsp, applyYouTubeReferrer, handle, productionCsp } = require("./security.cjs");
const registerIpc = require("./ipc.cjs");

app.setPath("userData", libraryDirectory());
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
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
// --port=<n> selects the Vite dev server port for unpackaged launches
// (npm run dev:electron passes the default 5173). A second instance can run
// its own Vite on another port and pass it here; SORI_DEV_PORT is a fallback.
const portArgIndex = process.argv.indexOf("--port");
const devPort =
  process.argv.find((arg) => arg.startsWith("--port="))?.slice("--port=".length) ||
  (portArgIndex >= 0 ? process.argv[portArgIndex + 1] : null) ||
  process.env.SORI_DEV_PORT ||
  null;
if (isDev && !/^\d+$/.test(devPort ?? "")) {
  throw new Error(
    "Development launch needs --port=<n> for the Vite server (see DEVELOPING.md) or use npm run dev.",
  );
}
const devOrigin = devPort ? `http://127.0.0.1:${devPort}` : null;
const devUrl = `${devOrigin}/`;
const distRoot = join(app.getAppPath(), "dist");
const pageUrl = isDev ? devUrl : `${APP_ORIGIN}/index.html`;
setAppOrigins([isDev ? devOrigin : APP_ORIGIN]);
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
    window.loadURL(smokeRoute ? `${pageUrl}#${smokeRoute}` : pageUrl);
  }
  return window;
}

app.whenReady().then(() => {
  if (!native) {
    dialog.showErrorBox(
      "Sori could not start",
      nativeStartupError() || "The local data service is unavailable.",
    );
    app.quit();
    return;
  }
  protocol.handle(APP_SCHEME, (request) => serveApp(request, distRoot, productionCsp));
  protocol.handle("sori-thumbnail", serveThumbnail);
  protocol.handle("sori-pdf", servePdf);
  protocol.handle("sori-media", serveMedia);
  applyCsp(isDev, devOrigin);
  applyYouTubeReferrer();
  registerIpc((channel, listener) => handle(pageUrl, channel, listener), native);
  createWindow();
});

app.on("window-all-closed", () => app.quit());
