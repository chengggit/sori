import assert from "node:assert/strict";
import { test } from "node:test";
import { selectChecks, planForEvent } from "../../scripts/ci-changes.mjs";

const none = { full: false, native: false, frontend: false, electron: false, setup: false };
const full = { full: true, native: true, frontend: true, electron: true, setup: true };

test("documentation and tooling changes do not select builds", () => {
  assert.deepEqual(
    selectChecks([
      "README.md",
      "docs/ARCHITECTURE.md",
      ".github/releases/v1.md",
      "images/pdf_view.png",
      ".agents/skills/svelte-code-writer/SKILL.md",
      ".opencode/opencode.json",
      ".vscode/settings.json",
      ".github/ISSUE_TEMPLATE/bug_report.yml",
      ".github/dependabot.yml",
      ".gitignore",
    ]),
    none,
  );
});

for (const [path, selected] of [
  ["src/pages/WatchPage.svelte", ["frontend"]],
  ["tests/e2e/fixtures.ts", ["frontend"]],
  ["src/lib/reader/tokens.test.ts", ["frontend"]],
  ["crates/sori-core/src/db.rs", ["native"]],
  ["crates/sori-core/vendor/kiwi-rs/src/lib.rs", ["native"]],
  ["scripts/smoke-migration.mjs", ["native"]],
  ["scripts/setup-kiwi.mjs", ["native", "setup"]],
  ["assets/kiwi/Kiwi-LICENSE", ["native", "setup"]],
  ["electron/main/ipc.cjs", ["native", "frontend", "electron"]],
  ["tests/electron/main.test.cjs", ["electron"]],
  ["tests/scripts/setup-kiwi.test.mjs", ["setup"]],
]) {
  test(`selects affected checks for ${path}`, () => {
    assert.deepEqual(selectChecks([path]), {
      ...none,
      ...Object.fromEntries(selected.map((key) => [key, true])),
    });
  });
}

test("mixed changes select the union; documentation cannot hide code changes", () => {
  assert.deepEqual(selectChecks(["README.md", "src/App.svelte", "crates/Cargo.lock"]), {
    ...none,
    native: true,
    frontend: true,
  });
  // --no-renames reports both the old code path and the new documentation path.
  assert.equal(selectChecks(["src/removed.ts", "docs/moved.md"]).frontend, true);
});

for (const path of [
  "package-lock.json",
  ".github/workflows/build-electron.yml",
  ".github/actions/setup/action.yml",
  ".prettierignore",
  ".prettierrc",
  "scripts/ci-changes.mjs",
  "scripts/build-native.mjs",
  "src/platform.ts",
  "src/bridge.ts",
  "vite.config.ts",
  "new-unknown/path",
  "assets/icon.png",
]) {
  test(`conservatively runs full validation for ${path}`, () => {
    assert.deepEqual(selectChecks([path]), full);
  });
}

test("empty or unavailable diffs run full validation", () => {
  assert.deepEqual(selectChecks([]), full);
  assert.deepEqual(selectChecks(null), full);
});

const base = "a".repeat(40),
  head = "b".repeat(40);
const pr = { pull_request: { base: { sha: base }, head: { sha: head } } };
test("PRs diff from the merge base; pushes diff their before/after commits", () => {
  for (const [name, event, range] of [
    ["pull_request", pr, `${base}...${head}`],
    ["push", { before: base, after: head }, `${base}..${head}`],
  ]) {
    assert.deepEqual(
      planForEvent(name, "refs/heads/main", event, (actual) => {
        assert.equal(actual, range);
        return ["README.md"];
      }),
      none,
    );
  }
});

test("manual runs, tags, unknown events and missing history run full validation", () => {
  for (const [name, ref, event] of [
    ["workflow_dispatch", "refs/heads/main", {}],
    ["push", "refs/tags/v1", { before: base, after: head }],
    ["unknown", "refs/heads/main", {}],
    ["push", "refs/heads/main", { before: "0".repeat(40), after: head }],
    ["pull_request", "refs/pull/1/merge", {}],
  ])
    assert.deepEqual(
      planForEvent(name, ref, event, () => assert.fail("must not diff")),
      full,
    );
});

test("git failures propagate instead of reporting successful skipped checks", () => {
  assert.throws(
    () =>
      planForEvent("pull_request", "refs/pull/1/merge", pr, () => {
        throw new Error("missing commit");
      }),
    /missing commit/,
  );
});

test("CLI writes usable workflow outputs from a real Git diff", async (t) => {
  const { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const directory = mkdtempSync(join(tmpdir(), "sori-ci-routing-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8" }).trim();
  git("init", "--quiet");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "CI routing test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(directory, "README.md"), "Initial\n");
  git("add", ".");
  git("commit", "--quiet", "-m", "Initial");
  const base = git("rev-parse", "HEAD");
  mkdirSync(join(directory, "src"));
  writeFileSync(join(directory, "src", "App.svelte"), "<p>Test</p>\n");
  git("add", ".");
  git("commit", "--quiet", "-m", "Renderer change");
  const eventPath = join(directory, "event.json"),
    outputPath = join(directory, "output");
  writeFileSync(eventPath, JSON.stringify({ before: base, after: git("rev-parse", "HEAD") }));
  execFileSync(
    process.execPath,
    [fileURLToPath(new URL("../../scripts/ci-changes.mjs", import.meta.url))],
    {
      cwd: directory,
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/main",
        GITHUB_EVENT_PATH: eventPath,
        GITHUB_OUTPUT: outputPath,
      },
    },
  );
  assert.deepEqual(
    Object.fromEntries(
      readFileSync(outputPath, "utf8")
        .trim()
        .split("\n")
        .map((line) => line.split("=")),
    ),
    {
      run_ci: "true",
      full: "false",
      native: "false",
      frontend: "true",
      electron: "false",
      setup: "false",
    },
  );
});
