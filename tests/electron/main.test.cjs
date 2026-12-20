const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

function loadMainModule(name, mocks, globals = {}) {
  const module = { exports: {} };
  runInNewContext(readFileSync(join(__dirname, "../../electron/main", name), "utf8"), {
    module,
    require: (id) =>
      Object.hasOwn(mocks, id)
        ? mocks[id]
        : id === "./dictionary-scrollbars.cjs"
          ? { attach() {} }
          : id === "./dictionary-view.cjs" || id === "./dictionaries.cjs"
            ? () => {}
            : id === "./app-protocol.cjs"
              ? {
                  APP_ORIGIN: "sori-app://app",
                  APP_SCHEME: "sori-app",
                  serveApp: async () => new Response(null),
                }
              : require(id),
    ...globals,
  });
  return module.exports;
}

test("native startup failure shows an error and quits", () => {
  let shown = null;
  let quit = false;
  let created = false;
  class Window {
    constructor() {
      created = true;
    }
  }
  loadMainModule(
    "index.cjs",
    {
      electron: {
        app: {
          isPackaged: true,
          setPath() {},
          getAppPath: () => "/app",
          whenReady: () => ({ then: (callback) => callback() }),
          on() {},
          quit() {
            quit = true;
          },
        },
        BrowserWindow: Window,
        protocol: { registerSchemesAsPrivileged() {}, handle() {} },
        dialog: {
          showErrorBox(title, message) {
            shown = { title, message };
          },
        },
      },
      "./runtime.cjs": {
        libraryDirectory: () => "/tmp/sori-startup-test",
        loadNative: () => null,
        nativeStartupError: () => "missing Kiwi resources",
      },
      "./app-protocol.cjs": {
        APP_ORIGIN: "sori-app://app",
        APP_SCHEME: "sori-app",
        serveApp() {},
      },
      "./media.cjs": { setAppOrigins() {} },
      "./security.cjs": {
        applyCsp() {},
        applyYouTubeReferrer() {},
        productionCsp: "default-src 'none'",
      },
      "./ipc.cjs": () => {},
    },
    { process: { argv: ["electron", ".", "--port=5173"], env: {} } },
  );
  assert.deepEqual(shown, {
    title: "Sori could not start",
    message: "missing Kiwi resources",
  });
  assert.equal(quit, true);
  assert.equal(created, false);
});

test("development and packaged windows remove the native menu bar", () => {
  for (const isPackaged of [false, true]) {
    let removed = false;
    class Window {
      webContents = { on() {}, setWindowOpenHandler() {} };
      removeMenu() {
        removed = true;
      }
      loadURL() {}
      loadFile() {}
    }
    loadMainModule(
      "index.cjs",
      {
        electron: {
          app: {
            isPackaged,
            setPath() {},
            getAppPath: () => "/app",
            whenReady: () => ({ then: (callback) => callback() }),
            on() {},
          },
          BrowserWindow: Window,
          protocol: { registerSchemesAsPrivileged() {}, handle() {} },
          dialog: { showErrorBox() {} },
        },
        "./runtime.cjs": {
          libraryDirectory: () => "/tmp/sori-menu-test",
          loadNative: () => ({}),
          nativeStartupError: () => "",
        },
        "./media.cjs": { setAppOrigins() {} },
        "./security.cjs": {
          applyCsp() {},
          applyYouTubeReferrer() {},
          productionCsp: "default-src 'none'",
        },
        "./ipc.cjs": () => {},
      },
      { process: { argv: ["electron", ".", "--port=5173"], env: {} } },
    );
    assert.equal(removed, true, `menu removed with isPackaged=${isPackaged}`);
  }
});

test("packaged windows load the renderer through the app scheme", () => {
  let loaded = "";
  const handled = new Map();
  class Window {
    webContents = { on() {}, setWindowOpenHandler() {} };
    removeMenu() {}
    loadURL(url) {
      loaded = url;
    }
  }
  loadMainModule(
    "index.cjs",
    {
      electron: {
        app: {
          isPackaged: true,
          setPath() {},
          getAppPath: () => "/app",
          whenReady: () => ({ then: (callback) => callback() }),
          on() {},
        },
        BrowserWindow: Window,
        protocol: {
          registerSchemesAsPrivileged() {},
          handle(scheme) {
            handled.set(scheme, true);
          },
        },
      },
      "./runtime.cjs": {
        libraryDirectory: () => "/tmp/sori-app-test",
        loadNative: () => ({}),
        nativeStartupError: () => "",
      },
      "./media.cjs": { setAppOrigins() {} },
      "./security.cjs": {
        applyCsp() {},
        applyYouTubeReferrer() {},
        productionCsp: "default-src 'none'",
      },
      "./ipc.cjs": () => {},
    },
    { process: { argv: ["electron", ".", "--port=5173"], env: {} } },
  );
  assert.equal(loaded, "sori-app://app/index.html");
  assert.equal(handled.has("sori-app"), true);
});

test("Ctrl/Cmd+Shift+I toggles DevTools on keydown without restoring a menu bar", () => {
  for (const platform of ["linux", "darwin"]) {
    const handlers = new Map();
    let toggles = 0,
      prevented = 0,
      removed = false;
    class Window {
      webContents = {
        on(name, handler) {
          handlers.set(name, handler);
        },
        setWindowOpenHandler() {},
        toggleDevTools() {
          toggles += 1;
        },
      };
      removeMenu() {
        removed = true;
      }
      loadURL() {}
      loadFile() {}
    }
    loadMainModule(
      "index.cjs",
      {
        electron: {
          app: {
            isPackaged: true,
            setPath() {},
            getAppPath: () => "/app",
            whenReady: () => ({ then: (callback) => callback() }),
            on() {},
          },
          BrowserWindow: Window,
          protocol: { registerSchemesAsPrivileged() {}, handle() {} },
          dialog: { showErrorBox() {} },
        },
        "./runtime.cjs": {
          libraryDirectory: () => "/tmp/sori-devtools-test",
          loadNative: () => ({}),
          nativeStartupError: () => "",
        },
        "./media.cjs": { setAppOrigins() {} },
        "./security.cjs": {
          applyCsp() {},
          applyYouTubeReferrer() {},
          productionCsp: "default-src 'none'",
        },
        "./ipc.cjs": () => {},
      },
      { process: { argv: ["electron", ".", "--port=5173"], env: {}, platform } },
    );
    const input = (overrides = {}) => ({
      type: "keyDown",
      key: "i",
      control: platform !== "darwin",
      meta: platform === "darwin",
      shift: true,
      alt: false,
      ...overrides,
    });
    const event = () => ({
      preventDefault() {
        prevented += 1;
      },
    });
    const beforeInput = handlers.get("before-input-event");
    beforeInput(event(), input());
    beforeInput(event(), input({ type: "keyUp" }));
    beforeInput(event(), input({ shift: false }));
    beforeInput(event(), input({ alt: true }));
    beforeInput(event(), input({ key: "j" }));
    assert.equal(toggles, 1, `one toggle on ${platform}`);
    assert.equal(prevented, 1, `one prevented keydown on ${platform}`);
    assert.equal(removed, true, `menu removed on ${platform}`);
  }
});

test("successful mutations notify the invoking renderer; failures do not", async () => {
  const handlers = new Map();
  const timers = [];
  const sent = [];
  const registerIpc = loadMainModule(
    "ipc.cjs",
    {
      electron: {},
      "./runtime.cjs": {},
      "./media.cjs": {},
      "./captions.cjs": { tracks: async () => ({}), fetch: async () => ({}) },
    },
    { setTimeout: (callback) => timers.push(callback) },
  );
  let reply = { ok: true, data: null, error: "" };
  registerIpc((channel, handler) => handlers.set(channel, handler), {
    invoke: async () => JSON.stringify(reply),
  });
  const invoke = handlers.get("core:invoke");
  const event = { sender: { send: (...args) => sent.push(args) } };
  assert.equal((await invoke(event, "document:add", {})).ok, true);
  assert.equal(timers.length, 1);
  timers.shift()();
  assert.equal(sent[0][0], "core:event");
  assert.equal(sent[0][1].name, "library-changed");

  for (const command of [
    "document:rename",
    "document:setThumbnail",
    "document:removeThumbnail",
    "video:rename",
    "video:setThumbnail",
    "video:removeThumbnail",
    "vocabulary:create",
    "vocabulary:import",
    "review:createDeck",
    "review:updateDeck",
    "review:deleteDeck",
    "review:saveSettings",
  ]) {
    await invoke(event, command, {});
    assert.equal(timers.length, 1, command);
    timers.shift()();
    assert.equal(sent.at(-1)[1].name, "library-changed", command);
  }

  for (const command of ["dictionary:saveOrder"]) {
    await invoke(event, command, {});
    assert.equal(timers.length, 1);
    timers.shift()();
    assert.equal(sent.at(-1)[1].name, "settings-changed");
  }

  for (const command of ["library:state", "document:read", "video:read", "vocabulary:find"]) {
    await invoke(event, command, {});
  }
  assert.equal(timers.length, 0);

  reply = { ok: false, data: null, error: "Import failed" };
  assert.equal((await invoke(event, "document:add", {})).error, "Import failed");
  await invoke(event, "analyzeText", {});
  await invoke(event, "youtube:subscriptions", {});
  await invoke(event, "dictionary:saveOrder", {});
  assert.equal(timers.length, 0);
  assert.equal(sent.length, 14);
});

test("YouTube embed settings detection inspects only the YouTube frame", async () => {
  const handlers = new Map();
  const registerIpc = loadMainModule("ipc.cjs", {
    electron: {},
    "./runtime.cjs": {},
    "./media.cjs": {},
    "./captions.cjs": { tracks: async () => ({}), fetch: async () => ({}) },
  });
  registerIpc((channel, handler) => handlers.set(channel, handler), {
    invoke: async () => "{}",
  });
  const handler = handlers.get("youtube:embedSettings");
  const other = {
    url: "https://example.com",
    executeJavaScript: async () => {
      throw new Error("wrong frame");
    },
  };
  const youtube = {
    url: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    isDestroyed: () => false,
    executeJavaScript: async (code) => code.includes("ytSpecBottomSheetLayoutHost"),
  };
  assert.equal(await handler({ sender: {} }), false);
  assert.equal(await handler({ sender: { mainFrame: { framesInSubtree: [other] } } }), false);
  assert.equal(await handler({ sender: { mainFrame: { framesInSubtree: [other, youtube] } } }), true);
});

test("IPC accepts only the app top-level frame in development and packages", async () => {
  const handlers = new Map();
  const { handle } = loadMainModule("security.cjs", {
    electron: { ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) } },
  });
  for (const pageUrl of [
    "http://127.0.0.1:5173/",
    "file:///app/dist/index.html",
    "sori-app://app/index.html",
  ]) {
    handle(pageUrl, "test", (_event, payload) => payload);
    const invoke = handlers.get("test");
    for (const suffix of ["", "#/library", "?test=1#/library"]) {
      assert.equal(invoke({ senderFrame: { url: pageUrl + suffix } }, "ok"), "ok");
    }
    for (const senderFrame of [
      null,
      { url: "https://example.com" },
      { url: pageUrl + "evil" },
      { url: pageUrl, parent: {} },
    ]) {
      assert.throws(() => invoke({ senderFrame }), /Unauthorized IPC caller/);
    }
  }
});

test("native resource paths resolve from the application root in dev and packages", () => {
  for (const isPackaged of [false, true]) {
    const initialized = [];
    const addon = {
      init: (path) => initialized.push(path),
      initDictionaries: (bundled, user) => initialized.push(bundled, user),
      initLibrary: (path) => initialized.push(path),
    };
    const addonPath = isPackaged
      ? "/bundle/app.asar.unpacked/native/sori-node.node"
      : "/repo/native/sori-node.node";
    const { loadNative, toolPath } = loadMainModule(
      "runtime.cjs",
      {
        electron: {
          app: {
            isPackaged,
            setName: () => {},
            getAppPath: () => "/repo",
            getPath: () => "/temp/library",
          },
        },
        "node:path": require("node:path").posix,
        [addonPath]: addon,
      },
      { process: { platform: "linux", resourcesPath: "/bundle", env: {} }, console },
    );
    assert.equal(loadNative(), addon);
    assert.equal(initialized[0], isPackaged ? "/bundle/kiwi" : "/repo/resources/kiwi");
    assert.equal(initialized[1], isPackaged ? "/bundle/dictionaries" : "/repo/resources/dictionaries");
    assert.equal(initialized[2], "/temp/library/dictionaries");
    assert.equal(initialized[3], "/temp/library");
    assert.equal(toolPath("ffmpeg"), isPackaged ? "/bundle/bin/ffmpeg" : "ffmpeg");
  }
});

test("dictionary download verifies checksum, publishes atomically, and removes packs", async () => {
  const { createHash } = require("node:crypto");
  const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const userData = mkdtempSync(join(tmpdir(), "sori-dict-download-"));
  const packBytes = Buffer.from("fake-pack-bytes");
  const sha256 = createHash("sha256").update(packBytes).digest("hex");
  const fetchStub = async () =>
    new Response(packBytes, { headers: { "content-length": String(packBytes.length) } });
  const register = loadMainModule(
    "dictionaries.cjs",
    { electron: { app: { getPath: () => userData } } },
    { fetch: fetchStub, AbortController, URL },
  );
  const handlers = new Map();
  register((channel, handler) => handlers.set(channel, handler));
  const sent = [];
  const event = { sender: { send: (_channel, payload) => sent.push(payload) } };
  const download = handlers.get("dictionaries:download");
  const payload = { packId: "en-wiktionary", url: "https://example.test/pack.sqlite3", sha256 };
  const destination = join(userData, "dictionaries", "en-wiktionary.sqlite3");

  await assert.rejects(download(event, { ...payload, sha256: "0".repeat(64) }), /failed verification/);
  assert.equal(existsSync(destination), false, "mismatch leaves no pack behind");

  const result = await download(event, payload);
  assert.equal(result.packId, "en-wiktionary");
  assert.equal(result.bytes, packBytes.length);
  assert.equal(readFileSync(destination, "utf8"), "fake-pack-bytes");
  assert.equal(existsSync(`${destination}.tmp`), false, "temporary file is published, not left");
  assert.ok(
    sent.some(
      (entry) => entry.name === "dictionary-download" && entry.payload.received === packBytes.length,
    ),
    "progress events are reported",
  );

  await handlers.get("dictionaries:remove")(event, { packId: "en-wiktionary" });
  assert.equal(existsSync(destination), false, "remove deletes the installed pack");
  await assert.rejects(
    download(event, { packId: "../escape", url: payload.url, sha256 }),
    /Invalid dictionary pack/,
  );
  rmSync(userData, { recursive: true, force: true });
});

test("dictionary download 404 is friendly packaged and falls back locally in dev", async () => {
  const { createHash } = require("node:crypto");
  const {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
  } = require("node:fs");
  const { tmpdir } = require("node:os");
  const userData = mkdtempSync(join(tmpdir(), "sori-dict-download-"));
  const packBytes = Buffer.from("fake-pack-bytes");
  const sha256 = createHash("sha256").update(packBytes).digest("hex");
  const payload = { packId: "en-wiktionary", url: "https://example.test/pack.sqlite3", sha256 };
  const event = { sender: { send: () => {} } };
  const notFound = async () => new Response(null, { status: 404 });
  const load = (app, fetchStub) => {
    const register = loadMainModule(
      "dictionaries.cjs",
      { electron: { app } },
      { fetch: fetchStub, AbortController, URL },
    );
    const handlers = new Map();
    register((channel, handler) => handlers.set(channel, handler));
    return handlers.get("dictionaries:download");
  };

  const packaged = load({ isPackaged: true, getPath: () => userData }, notFound);
  await assert.rejects(packaged(event, payload), /isn't available yet \(HTTP 404\)/);
  assert.equal(existsSync(join(userData, "dictionaries", "en-wiktionary.sqlite3")), false);

  const repoRoot = mkdtempSync(join(tmpdir(), "sori-dict-dev-"));
  mkdirSync(join(repoRoot, "release-assets"), { recursive: true });
  writeFileSync(join(repoRoot, "release-assets", "en-wiktionary.sqlite3"), packBytes);
  const dev = load(
    { isPackaged: false, getPath: () => userData, getAppPath: () => repoRoot },
    notFound,
  );
  const result = await dev(event, payload);
  assert.equal(result.bytes, packBytes.length);
  assert.equal(
    readFileSync(join(userData, "dictionaries", "en-wiktionary.sqlite3"), "utf8"),
    "fake-pack-bytes",
    "dev fallback installs the locally built pack",
  );
  rmSync(userData, { recursive: true, force: true });
  rmSync(repoRoot, { recursive: true, force: true });
});

test("vocabulary export saves the chosen format through the native dialog", async () => {
  const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const directory = mkdtempSync(join(tmpdir(), "sori-vocab-export-"));
  const handlers = new Map();
  const requested = [];
  let reply = { canceled: false, filePath: join(directory, "words") };
  const registerIpc = loadMainModule("ipc.cjs", {
    electron: {
      app: { getPath: (name) => (name === "documents" ? directory : "") },
      BrowserWindow: { fromWebContents: () => null },
      dialog: {
        showSaveDialog: async (_window, options) => {
          requested.push(options);
          return reply;
        },
      },
    },
    "./runtime.cjs": {},
    "./media.cjs": {},
    "./captions.cjs": { tracks: async () => ({}), fetch: async () => ({}) },
  });
  registerIpc((channel, handler) => handlers.set(channel, handler), {
    invoke: async () => "{}",
  });
  const save = handlers.get("vocabulary:export");
  const event = { sender: {} };
  const csv = "\ufeffWord\r\n개발하다\r\n";

  // Missing extension is appended; the dialog offers the matching filter.
  assert.equal(await save(event, { format: "csv", content: csv }), join(directory, "words.csv"));
  assert.equal(readFileSync(join(directory, "words.csv"), "utf8"), csv);
  assert.match(requested[0].defaultPath, /vocabulary-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(
    JSON.stringify(requested[0].filters),
    JSON.stringify([{ name: "CSV", extensions: ["csv"] }]),
  );

  // An existing extension is preserved; cancel writes nothing and returns null.
  reply = { canceled: false, filePath: join(directory, "backup.JSON") };
  assert.equal(
    await save(event, { format: "json", content: '{"format":"sori-vocabulary"}' }),
    join(directory, "backup.JSON"),
  );
  assert.equal(readFileSync(join(directory, "backup.JSON"), "utf8"), '{"format":"sori-vocabulary"}');
  assert.equal(
    JSON.stringify(requested[1].filters),
    JSON.stringify([{ name: "JSON", extensions: ["json"] }]),
  );
  reply = { canceled: true, filePath: join(directory, "ignored.csv") };
  assert.equal(await save(event, { format: "csv", content: csv }), null);
  assert.equal(existsSync(join(directory, "ignored.csv")), false);

  await assert.rejects(save(event, { format: "txt", content: csv }), /Unsupported/);
  await assert.rejects(save(event, { format: "csv", content: "" }), /no saved words/);
  await assert.rejects(save(event, { format: "csv", content: 42 }), /no saved words/);
  rmSync(directory, { recursive: true, force: true });
});

test("vocabulary import opens a JSON picker and rejects other extensions", async () => {
  const handlers = new Map();
  const requested = [];
  let reply = { canceled: false, filePaths: ["/tmp/vocabulary-backup.json"] };
  const registerIpc = loadMainModule("ipc.cjs", {
    electron: {
      app: { getPath: () => "" },
      BrowserWindow: { fromWebContents: () => null },
      dialog: {
        showOpenDialog: async (_window, options) => {
          requested.push(options);
          return reply;
        },
      },
    },
    "./runtime.cjs": {},
    "./media.cjs": {},
    "./captions.cjs": { tracks: async () => ({}), fetch: async () => ({}) },
  });
  registerIpc((channel, handler) => handlers.set(channel, handler), {
    invoke: async () => "{}",
  });
  const open = handlers.get("dialog:openVocabulary");
  const event = { sender: {} };

  assert.equal(await open(event), "/tmp/vocabulary-backup.json");
  assert.equal(requested[0].title, "Import vocabulary backup");
  assert.equal(JSON.stringify(requested[0].properties), JSON.stringify(["openFile"]));
  assert.equal(
    JSON.stringify(requested[0].filters),
    JSON.stringify([{ name: "JSON backup", extensions: ["json"] }]),
  );

  reply = { canceled: true, filePaths: [] };
  assert.equal(await open(event), null);
  reply = { canceled: false, filePaths: ["/tmp/backup.csv"] };
  await assert.rejects(open(event), /\.json vocabulary backup/);
});

test("app protocol serves bundled files with CSP and rejects traversal", async () => {
  const { pathToFileURL } = require("node:url");
  const fetched = [];
  const { APP_ORIGIN, serveApp } = loadMainModule(
    "app-protocol.cjs",
    {
      electron: {
        net: {
          fetch: async (url) => {
            fetched.push(url);
            return new Response("body", {
              status: 200,
              headers: { "content-type": "application/octet-stream" },
            });
          },
        },
      },
    },
    { Response, Headers, URL },
  );

  const html = await serveApp(
    { url: `${APP_ORIGIN}/index.html`, method: "GET" },
    "/app/dist",
    "default-src 'none'",
  );
  assert.equal(html.status, 200);
  assert.equal(html.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(html.headers.get("content-security-policy"), "default-src 'none'");
  assert.equal(fetched[0], pathToFileURL("/app/dist/index.html").href);

  const script = await serveApp(
    { url: `${APP_ORIGIN}/assets/app.js`, method: "GET" },
    "/app/dist",
    "default-src 'none'",
  );
  assert.equal(script.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal(script.headers.get("content-security-policy"), null);

  fetched.length = 0;
  for (const url of [`${APP_ORIGIN}/%2e%2e%2fsecret.txt`, "sori-app://other/index.html"]) {
    assert.equal(
      (await serveApp({ url, method: "GET" }, "/app/dist", "default-src 'none'")).status,
      404,
    );
  }
  assert.deepEqual(fetched, []);
});

test("media probe failures are returned as errors", async () => {
  const handlers = new Map();
  const registerIpc = loadMainModule("ipc.cjs", {
    electron: {},
    "./runtime.cjs": { toolPath: () => "ffprobe" },
    "./media.cjs": { currentMedia: () => ({ local: "/tmp/video.mkv" }) },
    "./captions.cjs": { tracks: async () => ({}), fetch: async () => ({}) },
    "node:child_process": {
      execFile: (_file, _args, _options, callback) => {
        callback(Object.assign(new Error("missing"), { code: "ENOENT" }));
      },
    },
  });
  registerIpc((channel, handler) => handlers.set(channel, handler), null);
  const event = { sender: {} };

  await assert.rejects(handlers.get("video:probe")(event, "id"), /Install FFprobe/);
  await assert.rejects(handlers.get("video:track")(event, "id", 1), /Install FFprobe/);
});

test("native startup failure is retained for the main process", () => {
  const addon = {
    init() {
      throw new Error("missing Kiwi resources");
    },
    initLibrary() {},
  };
  const { loadNative, nativeStartupError } = loadMainModule(
    "runtime.cjs",
    {
      electron: {
        app: {
          isPackaged: false,
          setName() {},
          getAppPath: () => "/repo",
          getPath: () => "/temp/library",
        },
      },
      "node:path": require("node:path").posix,
      "/repo/native/sori-node.node": addon,
    },
    { process: { platform: "linux", resourcesPath: "/bundle", env: {} }, console: { error() {} } },
  );

  assert.equal(loadNative(), null);
  assert.equal(nativeStartupError(), "missing Kiwi resources");
});

test("thumbnail protocol only serves managed numeric JPEG paths", async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const directory = mkdtempSync(join(tmpdir(), "sori-thumbnails-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, "thumbnails"));
  writeFileSync(join(directory, "thumbnails/1.jpg"), Buffer.from([255, 216, 255, 217]));
  writeFileSync(join(directory, "thumbnails/custom-document-1.png"), Buffer.from([137, 80, 78, 71]));
  writeFileSync(join(directory, "thumbnails/custom-video-1.webp"), Buffer.from("RIFF"));
  const { serveThumbnail, setAppOrigins } = loadMainModule(
    "media.cjs",
    { electron: { app: { getPath: () => directory } } },
    { Response },
  );
  setAppOrigins(["sori-app://app"]);
  const request = (origin) => ({
    url: "sori-thumbnail://video/1.jpg",
    method: "GET",
    headers: new Headers(origin ? { origin } : {}),
  });
  const good = await serveThumbnail(request("sori-app://app"));
  assert.equal(good.status, 200);
  assert.equal(good.headers.get("content-type"), "image/jpeg");
  assert.equal(good.headers.get("access-control-allow-origin"), "sori-app://app");
  assert.equal((await good.arrayBuffer()).byteLength, 4);
  const anonymous = await serveThumbnail(request());
  assert.equal(anonymous.status, 200);
  assert.equal(anonymous.headers.get("access-control-allow-origin"), null);
  assert.equal((await serveThumbnail(request("https://naver.example"))).status, 403);
  const documentCover = await serveThumbnail({
    url: "sori-thumbnail://document/custom-document-1.png",
    method: "GET",
    headers: new Headers(),
  });
  assert.equal(documentCover.status, 200);
  assert.equal(documentCover.headers.get("content-type"), "image/png");
  const videoCover = await serveThumbnail({
    url: "sori-thumbnail://video/custom-video-1.webp",
    method: "GET",
    headers: new Headers(),
  });
  assert.equal(videoCover.status, 200);
  assert.equal(videoCover.headers.get("content-type"), "image/webp");
  assert.equal(
    (
      await serveThumbnail({
        url: "sori-thumbnail://video/custom-document-1.png",
        method: "GET",
        headers: new Headers(),
      })
    ).status,
    404,
  );
  assert.equal(
    (await serveThumbnail({ url: "sori-thumbnail://video/1.jpg", method: "HEAD" })).body,
    null,
  );
  for (const url of [
    "sori-thumbnail://video/../1.jpg",
    "sori-thumbnail://video/0.jpg",
    "sori-thumbnail://other/1.jpg",
    "sori-thumbnail://video/2.jpg",
  ]) {
    assert.equal((await serveThumbnail({ url, method: "GET" })).status, 404);
  }
  assert.equal(
    (await serveThumbnail({ url: "sori-thumbnail://video/1.jpg", method: "POST" })).status,
    405,
  );
});

test("pdf protocol grants CORS only to the app origin", async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const directory = mkdtempSync(join(tmpdir(), "sori-pdf-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, "pdfs"));
  writeFileSync(join(directory, "pdfs/1.pdf"), Buffer.from("%PDF-1.4"));
  const { servePdf, setAppOrigins } = loadMainModule(
    "media.cjs",
    { electron: { app: { getPath: () => directory } } },
    { Response },
  );
  setAppOrigins(["sori-app://app"]);
  const request = (origin) => ({
    url: "sori-pdf://pdf/1.pdf",
    method: "HEAD",
    headers: new Headers(origin ? { origin } : {}),
  });

  const allowed = await servePdf(request("sori-app://app"));
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "sori-app://app");
  assert.equal((await servePdf(request("https://naver.example"))).status, 403);
  assert.equal((await servePdf(request())).headers.get("access-control-allow-origin"), null);
});

test("CSP allows HTTPS dictionary frames without overwriting their response policy", () => {
  let onHeaders;
  const { applyCsp } = loadMainModule("security.cjs", {
    electron: {
      session: {
        defaultSession: {
          webRequest: {
            onHeadersReceived: (handler) => {
              onHeaders = handler;
            },
          },
        },
      },
    },
  });
  applyCsp(false);
  let result;
  const original = {
    "Content-Security-Policy": ["script-src https://dictionary.example"],
    "X-Frame-Options": ["SAMEORIGIN"],
  };
  onHeaders({ resourceType: "subFrame", responseHeaders: original }, (value) => {
    result = value;
  });
  assert.equal(result.responseHeaders, original);
  onHeaders({ resourceType: "mainFrame", responseHeaders: {} }, (value) => {
    result = value;
  });
  const policy = result.responseHeaders["Content-Security-Policy"][0];
  assert.match(policy, /frame-src https:;/);
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /script-src 'self' https:\/\/www.youtube.com;/);
  assert.match(policy, /connect-src sori-pdf: sori-media:/);
  assert.doesNotMatch(policy, /ws:\/\//);

  applyCsp(true, "http://127.0.0.1:5174");
  onHeaders({ resourceType: "mainFrame", responseHeaders: {} }, (value) => {
    result = value;
  });
  assert.match(result.responseHeaders["Content-Security-Policy"][0], /ws:\/\/127\.0\.0\.1:5174/);
});

test("YouTube embeds receive a valid Referer from packaged pages", () => {
  let filter;
  let onBeforeSend;
  const { applyYouTubeReferrer } = loadMainModule("security.cjs", {
    electron: {
      session: {
        defaultSession: {
          webRequest: {
            onBeforeSendHeaders: (detailsFilter, handler) => {
              filter = detailsFilter;
              onBeforeSend = handler;
            },
          },
        },
      },
    },
  });
  applyYouTubeReferrer();
  assert.equal(
    Array.from(filter.urls).join(","),
    "https://youtube.com/*,https://www.youtube.com/*,https://*.youtube.com/*,https://*.youtube-nocookie.com/*,https://*.ytimg.com/*,https://*.ggpht.com/*,https://*.googlevideo.com/*",
  );
  let result;
  onBeforeSend({ requestHeaders: { "User-Agent": ["Sori"] } }, (value) => {
    result = value;
  });
  assert.equal(result.requestHeaders.Referer, "https://github.com/chengggit/sori/");
  assert.equal(result.requestHeaders["User-Agent"][0], "Sori");
});

test("released video URLs reject new requests while existing streams can finish", async (t) => {
  const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const directory = mkdtempSync(join(tmpdir(), "sori-media-release-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "sample.mkv");
  const bytes = Buffer.from("fixture video contents");
  writeFileSync(file, bytes);
  const media = loadMainModule("media.cjs", { electron: {} }, { Response });
  const request = (url) => ({ url, method: "GET", headers: new Headers() });
  const first = await media.exposeVideo(file, 1);
  const other = await media.exposeVideo(file, 2);
  const active = media.serveMedia(request(first.url));
  media.releaseVideo(first.id, 2);
  assert.equal(media.currentMedia(first.id).id, first.id, "another window cannot revoke it");
  media.releaseVideo(first.id, 1);
  media.releaseVideo(first.id, 1);
  assert.throws(() => media.currentMedia(first.id), /no longer available/);
  assert.equal(media.serveMedia(request(first.url)).status, 404);
  assert.deepEqual(Buffer.from(await active.arrayBuffer()), bytes);
  for (let count = 0; count < 20; count++) {
    const record = await media.exposeVideo(file, 1);
    media.releaseVideo(record.id, 1);
    assert.throws(() => media.currentMedia(record.id), /no longer available/);
  }
  const remaining = await media.exposeVideo(file, 1);
  media.releaseVideos(1);
  assert.throws(() => media.currentMedia(remaining.id), /no longer available/);
  assert.equal(media.currentMedia(other.id).id, other.id);
  media.releaseVideos(2);
  assert.equal(media.serveMedia(request(other.url)).status, 404);
});

test("renderer closure and crashes revoke owned videos, including late exposure replies", async () => {
  const { EventEmitter } = require("node:events");
  for (const reason of ["destroyed", "render-process-gone"]) {
    const handlers = new Map();
    const revoked = [],
      released = [];
    let finish;
    let defer = false;
    const register = loadMainModule("ipc.cjs", {
      electron: {},
      "./runtime.cjs": {},
      "./captions.cjs": { tracks: async () => ({}), fetch: async () => ({}) },
      "./media.cjs": {
        exposeVideo: async () => {
          if (defer)
            await new Promise((resolve) => {
              finish = resolve;
            });
          return { id: "record", url: "sori-media://watch/record/video.mkv", local: "/fixture.mkv" };
        },
        releaseVideo: (...args) => released.push(args),
        releaseVideos: (owner) => revoked.push(owner),
      },
    });
    register((channel, handler) => handlers.set(channel, handler), null);
    const sender = new EventEmitter();
    sender.id = 42;
    sender.isDestroyed = () => false;
    const event = { sender };
    await handlers.get("video:expose")(event, "/fixture.mkv");
    sender.emit(reason);
    assert.deepEqual(revoked, [42]);
    await handlers.get("video:release")(event, "record");
    assert.deepEqual(released, [["record", 42]]);
    defer = true;
    const closing = new EventEmitter();
    closing.id = 43;
    closing.isDestroyed = () => false;
    const pending = handlers.get("video:expose")({ sender: closing }, "/fixture.mkv");
    closing.emit(reason);
    finish();
    await assert.rejects(pending, /no longer available/);
    assert.deepEqual(released.at(-1), ["record", 43]);
  }
});
