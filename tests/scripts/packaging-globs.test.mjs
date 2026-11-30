import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { FileMatcher } = require("app-builder-lib/out/fileMatcher.js");
const root = resolve("packaging-fixture");
const file = { isDirectory: () => false };
const directory = { isDirectory: () => true };

// Exercise the packager's adapter, including its use of Minimatch.set and partial
// directory matching, so dependency updates cannot silently omit app resources.
test("packager includes app resources and excludes unrelated files", () => {
  const matcher = new FileMatcher(root, resolve("packaging-output"), (value) => value, [
    "dist/**",
    "electron/**",
    "native/**",
    "tests/smoke/**",
    "package.json",
    "!**/*.map",
  ]).createFilter();
  for (const path of [
    "dist/index.html",
    "dist/assets/font.otf",
    "electron/main/index.cjs",
    "native/sori-node.node",
    "tests/smoke/desktop.cjs",
    "package.json",
  ]) {
    assert.equal(matcher(join(root, path), file), true, path);
  }
  for (const path of ["src/App.svelte", "dist/assets/index.js.map", "README.md"]) {
    assert.equal(matcher(join(root, path), file), false, path);
  }
  assert.equal(matcher(join(root, "electron"), directory), true);
});

test("packager handles literal directory patterns and Windows-style separators", () => {
  for (const pattern of ["resources/kiwi", "resources\\kiwi"]) {
    const matcher = new FileMatcher(root, resolve("packaging-output"), (value) => value, [
      pattern,
    ]).createFilter();
    assert.equal(matcher(join(root, "resources/kiwi/models/cong/base/cong.mdl"), file), true);
    assert.equal(matcher(join(root, "resources/unrelated.txt"), file), false);
  }
});

test("universal packager matching supports basenames and glob exclusions", () => {
  const universalRequire = createRequire(require.resolve("@electron/universal"));
  const { minimatch } = universalRequire("minimatch");
  assert.equal(minimatch("Frameworks/helper.node", "*.node", { matchBase: true }), true);
  assert.equal(minimatch("Frameworks/helper.dylib", "*.node", { matchBase: true }), false);
  assert.equal(minimatch("App/Info.plist", "**/Info.plist", { matchBase: true }), true);
});
