const { BrowserWindow, WebContentsView } = require("electron");

function allowed(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "krdict.korean.go.kr" &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

module.exports = function registerDictionaryView(handle) {
  const views = new Map();
  const tracked = new WeakSet();
  const sessions = new WeakSet();
  function dispose(sender, id) {
    const record = views.get(sender);
    if (!record || (id && record.id !== id)) return;
    views.delete(sender);
    if (
      !record.view.webContents.isDestroyed() &&
      record.view.webContents.isFocused?.() &&
      !sender.isDestroyed()
    )
      sender.focus();
    if (!record.window.isDestroyed()) record.window.contentView.removeChildView(record.view);
    if (!record.view.webContents.isDestroyed()) record.view.webContents.close();
  }
  handle("dictionary:view", (event, payload = {}) => {
    try {
      const sender = event.sender;
      if (typeof payload.id !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(payload.id))
        throw new Error("Invalid dictionary view ID.");
      if (payload.close) {
        dispose(sender, payload.id);
        return { ok: true, data: null, error: "" };
      }
      const window = BrowserWindow.fromWebContents(sender);
      if (!window || window.isDestroyed()) throw new Error("Dictionary window unavailable.");
      const word = payload.word;
      if (typeof word !== "string" || !word.trim() || word.length > 200)
        throw new Error("Invalid dictionary word.");
      const bounds = payload.bounds;
      if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite))
        throw new Error("Invalid dictionary bounds.");
      let record = views.get(sender);
      if (record && record.id !== payload.id) {
        dispose(sender);
        record = null;
      }
      if (!record && !payload.visible) return { ok: true, data: null, error: "" };
      if (!record) {
        const view = new WebContentsView({
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            partition: "sori-krdict",
            navigateOnDragDrop: false,
          },
        });
        record = {
          id: payload.id,
          window,
          view,
          word: null,
          status: "loading",
          error: "",
          visible: false,
        };
        views.set(sender, record);
        window.contentView.addChildView(view);
        view.setVisible(false);
        const contents = view.webContents;
        contents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
          callback(false),
        );
        contents.session.setPermissionCheckHandler(() => false);
        if (!sessions.has(contents.session)) {
          sessions.add(contents.session);
          contents.session.on("will-download", (event) => event.preventDefault());
        }
        const notify = (status, error = "") => {
          if (views.get(sender) !== record) return;
          record.status = status;
          record.error = error;
          const visible = record.visible && status === "loaded";
          if (!visible && contents.isFocused?.() && !sender.isDestroyed()) sender.focus();
          view.setVisible(visible);
          if (!sender.isDestroyed())
            sender.send("core:event", {
              name: "dictionary-view-state",
              data: { id: record.id, status, error },
            });
        };
        record.notify = notify;
        contents.on("did-start-loading", () => notify("loading"));
        contents.on("did-finish-load", () => {
          if (record.status !== "error") {
            void contents
              .insertCSS(require("./dictionary-scrollbars.cjs").css, { cssOrigin: "user" })
              .catch(() => {});
            notify("loaded");
          }
        });
        contents.on("did-fail-load", (_event, code, _description, _url, mainFrame) => {
          if (mainFrame && code !== -3)
            notify("error", "KRDict could not load. Retry or open it in your browser.");
        });
        contents.on("render-process-gone", () =>
          notify("error", "KRDict stopped responding. Retry to reload."),
        );
        for (const name of ["will-navigate", "will-redirect"])
          contents.on(name, (event, url) => {
            if (!allowed(url)) event.preventDefault();
          });
        contents.setWindowOpenHandler(({ url }) => {
          if (allowed(url)) void contents.loadURL(url).catch(() => {});
          return { action: "deny" };
        });
        contents.on("before-input-event", (event, input) => {
          if (input.type === "keyDown" && input.key === "Escape") {
            event.preventDefault();
            sender.send("core:event", { name: "dictionary-view-escape", data: { id: record.id } });
          }
        });
        if (!tracked.has(sender)) {
          tracked.add(sender);
          window.once("closed", () => dispose(sender));
          sender.once("destroyed", () => dispose(sender));
          sender.on("render-process-gone", () => dispose(sender));
        }
      }
      const size = window.getContentBounds();
      const x = Math.max(0, Math.min(size.width, Math.round(bounds.x)));
      const y = Math.max(0, Math.min(size.height, Math.round(bounds.y)));
      const width = Math.max(0, Math.min(size.width - x, Math.round(bounds.width)));
      const height = Math.max(0, Math.min(size.height - y, Math.round(bounds.height)));
      record.view.setBounds({ x, y, width, height });
      const zoom =
        typeof payload.zoom === "number" && Number.isFinite(payload.zoom)
          ? Math.max(0.5, Math.min(1.5, payload.zoom))
          : 1;
      record.view.webContents.setZoomFactor(zoom);
      record.visible = !!payload.visible && width > 0 && height > 0;
      if (!record.visible && record.view.webContents.isFocused?.() && !sender.isDestroyed())
        sender.focus();
      record.view.setVisible(record.visible && record.status === "loaded");
      if (record.word !== word || payload.reload) {
        record.word = word;
        record.status = "loading";
        record.error = "";
        record.view.setVisible(false);
        const url = `https://krdict.korean.go.kr/m/eng/searchResult?mainSearchWord=${encodeURIComponent(word.trim())}`;
        const generation = (record.loadGeneration ?? 0) + 1;
        record.loadGeneration = generation;
        void record.view.webContents.loadURL(url).catch(() => {
          if (record.loadGeneration === generation && record.word === word)
            record.notify("error", "KRDict could not load. Retry or open it in your browser.");
        });
      }
      return { ok: true, data: { status: record.status, error: record.error }, error: "" };
    } catch (error) {
      return { ok: false, data: null, error: error.message };
    }
  });
};
module.exports.allowed = allowed;
