const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

function loadUpdates(version = "0.4.0", fetchImpl = () => Promise.reject(new Error("unused"))) {
  const module = { exports: {} };
  runInNewContext(readFileSync(join(__dirname, "../../electron/main/updates.cjs"), "utf8"), {
    module,
    require: (id) =>
      id === "electron"
        ? {
            app: { getVersion: () => version },
            net: { fetch: fetchImpl },
          }
        : require(id),
    setTimeout,
    clearTimeout,
    URL,
    AbortController,
  });
  return module.exports;
}

function reply(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  };
}

test("version comparison handles v prefixes, multiple digits, and invalid tags", () => {
  const { compareVersions, isNewerVersion, parseVersion, validateReleaseUrl, RELEASES_PAGE } =
    loadUpdates();
  assert.equal(isNewerVersion("0.5.0", "0.4.0"), true);
  assert.equal(isNewerVersion("v0.5.0", "0.4.0"), true);
  assert.equal(isNewerVersion("0.10.0", "0.9.0"), true);
  assert.equal(isNewerVersion("0.4.0", "0.4.0"), false);
  assert.equal(isNewerVersion("0.3.9", "0.4.0"), false);
  assert.equal(compareVersions("bad", "0.4.0"), 0);
  assert.equal(
    JSON.stringify(parseVersion("v1.2.3")),
    JSON.stringify({ raw: "v1.2.3", normalized: "1.2.3", parts: [1, 2, 3] }),
  );
  assert.equal(parseVersion("1.2.3-beta.1"), null);
  assert.equal(parseVersion("1.2"), null);
  assert.equal(
    validateReleaseUrl("https://github.com/chengggit/sori/releases/tag/v0.5.0"),
    "https://github.com/chengggit/sori/releases/tag/v0.5.0",
  );
  assert.equal(validateReleaseUrl("https://github.com/other/sori/releases/tag/v0.5.0"), RELEASES_PAGE);
  assert.equal(
    validateReleaseUrl("http://github.com/chengggit/sori/releases/tag/v0.5.0"),
    RELEASES_PAGE,
  );
  assert.equal(validateReleaseUrl("not a url"), RELEASES_PAGE);
});

test("update check sends GitHub headers and reports a newer stable release", async () => {
  let request = null;
  const { checkForUpdates, RELEASES_API } = loadUpdates("0.4.0", (url, options) => {
    request = { url, options };
    return Promise.resolve(
      reply(200, {
        tag_name: "v0.5.0",
        html_url: "https://github.com/chengggit/sori/releases/tag/v0.5.0",
      }),
    );
  });
  assert.equal(
    JSON.stringify(await checkForUpdates()),
    JSON.stringify({
      currentVersion: "0.4.0",
      latestVersion: "0.5.0",
      updateAvailable: true,
      releaseUrl: "https://github.com/chengggit/sori/releases/tag/v0.5.0",
    }),
  );
  assert.equal(request.url, RELEASES_API);
  assert.equal(request.options.headers.Accept, "application/vnd.github+json");
  assert.equal(request.options.headers["User-Agent"], "Sori/0.4.0");
  assert.equal(request.options.headers["X-GitHub-Api-Version"], "2022-11-28");
  assert.ok(request.options.signal instanceof AbortSignal);
});

test("update check treats equal or older releases as up to date and falls back to a safe URL", async () => {
  const same = loadUpdates("0.4.0", () =>
    Promise.resolve(reply(200, { tag_name: "0.4.0", html_url: "https://evil.example/release" })),
  );
  assert.equal(
    JSON.stringify(await same.checkForUpdates()),
    JSON.stringify({
      currentVersion: "0.4.0",
      latestVersion: "0.4.0",
      updateAvailable: false,
      releaseUrl: "https://github.com/chengggit/sori/releases/latest",
    }),
  );
  const older = loadUpdates("0.4.0", () =>
    Promise.resolve(
      reply(200, {
        tag_name: "v0.3.9",
        html_url: "https://github.com/chengggit/sori/releases/tag/v0.3.9",
      }),
    ),
  );
  assert.equal((await older.checkForUpdates()).updateAvailable, false);
});

test("update check surfaces readable failures", async () => {
  const status = (code) =>
    loadUpdates("0.4.0", () => Promise.resolve(reply(code, {}))).checkForUpdates();
  await assert.rejects(status(403), /limiting update checks/);
  await assert.rejects(status(404), /No published release/);
  await assert.rejects(status(500), /Couldn't check for updates/);
  const offline = loadUpdates("0.4.0", () => Promise.reject(new TypeError("fetch failed")));
  await assert.rejects(offline.checkForUpdates(), /Check your connection/);
  const timeout = loadUpdates("0.4.0", () =>
    Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
  );
  await assert.rejects(timeout.checkForUpdates(), /timed out/);
  const badJson = loadUpdates("0.4.0", () =>
    Promise.resolve({
      status: 200,
      ok: true,
      json: async () => {
        throw new SyntaxError("bad json");
      },
    }),
  );
  await assert.rejects(badJson.checkForUpdates(), /Couldn't read the update information/);
  const badTag = loadUpdates("0.4.0", () =>
    Promise.resolve(reply(200, { tag_name: "nightly", html_url: "" })),
  );
  await assert.rejects(badTag.checkForUpdates(), /invalid version tag/);
  const badCurrent = loadUpdates("dev", () =>
    Promise.resolve(reply(200, { tag_name: "0.5.0", html_url: "" })),
  );
  await assert.rejects(badCurrent.checkForUpdates(), /current app version/);
});

test("update IPC handlers expose the version and check result", async () => {
  const { readFileSync: read } = require("node:fs");
  const { runInNewContext: run } = require("node:vm");
  const handlers = new Map();
  const module = { exports: {} };
  run(read(join(__dirname, "../../electron/main/ipc.cjs"), "utf8"), {
    module,
    require: (id) => {
      if (id === "electron") return { app: { getVersion: () => "0.4.0", isPackaged: true }, shell: {} };
      if (id === "./updates.cjs")
        return {
          checkForUpdates: async () => ({
            currentVersion: "0.4.0",
            latestVersion: "0.5.0",
            updateAvailable: true,
            releaseUrl: "https://github.com/chengggit/sori/releases/tag/v0.5.0",
          }),
        };
      if (id === "./dictionary-view.cjs") return () => {};
      if (id === "./runtime.cjs") return { toolPath: () => "" };
      if (id === "./media.cjs")
        return {
          exposeVideo() {},
          releaseVideo() {},
          releaseVideos() {},
          videoExtensions: [],
          textCodecs: new Set(),
          subtitleLimit: 1,
        };
      if (id === "./captions.cjs") return { tracks: async () => ({}), fetch: async () => ({}) };
      if (id.startsWith("node:")) return require(id);
      return require(id);
    },
    process,
    setTimeout,
    clearTimeout,
  });
  module.exports((channel, handler) => handlers.set(channel, handler), null);
  assert.equal(
    JSON.stringify(await handlers.get("app:version")()),
    '{"version":"0.4.0","development":false}',
  );
  assert.equal((await handlers.get("updates:check")()).latestVersion, "0.5.0");
});
