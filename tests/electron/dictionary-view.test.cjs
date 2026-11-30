const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { EventEmitter } = require("node:events");
const { join } = require("node:path");

test("KRDict browser view is isolated, mobile, bounded and disposed by owner", async () => {
  const sender = new EventEmitter();
  sender.isDestroyed = () => false;
  const notifications = [];
  sender.send = (_channel, data) => notifications.push(data);
  const window = new EventEmitter();
  const children = [];
  window.isDestroyed = () => false;
  window.getContentBounds = () => ({ width: 1000, height: 700 });
  window.contentView = {
    addChildView: (view) => children.push(view),
    removeChildView: (view) => children.splice(children.indexOf(view), 1),
  };
  class View {
    constructor(options) {
      this.options = options;
      this.webContents = new EventEmitter();
      this.webContents.session = new EventEmitter();
      this.webContents.session.setPermissionRequestHandler = (callback) => (this.permission = callback);
      this.webContents.session.setPermissionCheckHandler = () => {};
      this.webContents.insertCSS = async () => "scrollbars";
      this.webContents.setZoomFactor = (value) => (this.zoom = value);
      this.webContents.setWindowOpenHandler = (handler) => (this.open = handler);
      this.webContents.loadURL = async (url) => {
        this.url = url;
      };
      this.webContents.isDestroyed = () => this.closed;
      this.webContents.close = () => (this.closed = true);
    }
    setVisible(value) {
      this.visible = value;
    }
    setBounds(value) {
      this.bounds = value;
    }
  }
  const module = { exports: {} };
  runInNewContext(readFileSync(join(__dirname, "../../electron/main/dictionary-view.cjs"), "utf8"), {
    module,
    URL,
    require: (id) =>
      id === "./dictionary-scrollbars.cjs"
        ? { css: "" }
        : { BrowserWindow: { fromWebContents: () => window }, WebContentsView: View },
  });
  let invoke;
  module.exports((_channel, handler) => (invoke = (payload) => handler({ sender }, payload)));
  const request = {
    id: "test",
    word: "울면서",
    visible: true,
    bounds: { x: 700, y: 100, width: 500, height: 800 },
  };
  assert.equal(invoke(request).ok, true);
  const view = children[0];
  assert.equal(view.options.webPreferences.nodeIntegration, false);
  assert.equal(view.options.webPreferences.sandbox, true);
  assert.equal(view.options.webPreferences.preload, undefined);
  assert.equal(view.options.webPreferences.partition, "sori-krdict");
  assert.equal(new URL(view.url).pathname, "/m/eng/searchResult");
  assert.equal(new URL(view.url).searchParams.get("mainSearchWord"), "울면서");
  assert.equal(view.bounds.width, 300);
  assert.equal(view.bounds.height, 600);
  view.webContents.emit("did-finish-load");
  assert.equal(view.visible, true);
  assert.equal(notifications.at(-1).data.status, "loaded");
  invoke({ ...request, visible: false });
  assert.equal(view.visible, false);
  let prevented = false;
  view.webContents.emit(
    "will-navigate",
    { preventDefault: () => (prevented = true) },
    "https://evil.example/",
  );
  assert.equal(prevented, true);
  assert.equal(view.open({ url: "https://evil.example/" }).action, "deny");
  invoke({ id: "old", close: true });
  assert.equal(children.length, 1);
  invoke({ id: "test", close: true });
  assert.equal(view.closed, true);
  assert.equal(children.length, 0);
});

test("dictionary iframe scrollbar styling excludes the app, YouTube and unrelated nested frames", async () => {
  const handlers = new Map();
  const mainFrame = {};
  let styled = 0;
  let frame = {
    url: "https://korean.dict.naver.com/koendict/",
    parent: mainFrame,
    executeJavaScript: async (script) => {
      assert.ok(script.includes("adoptedStyleSheets"));
      styled++;
    },
  };
  const module = { exports: {} };
  runInNewContext(
    readFileSync(join(__dirname, "../../electron/main/dictionary-scrollbars.cjs"), "utf8"),
    {
      module,
      URL,
      require: () => ({ webFrameMain: { fromId: () => frame } }),
    },
  );
  module.exports.attach({ mainFrame, on: (event, handler) => handlers.set(event, handler) });
  const finish = handlers.get("did-frame-finish-load");
  finish({}, false, 1, 2);
  assert.equal(styled, 1);
  finish({}, true, 1, 2);
  frame.url = "https://www.youtube.com/embed/abcdefghijk";
  finish({}, false, 1, 2);
  frame.url = "https://example.com";
  frame.parent = {};
  finish({}, false, 1, 2);
  assert.equal(styled, 1);
});
