import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const groups = ["native", "frontend", "electron", "setup"];
const fullPlan = () => ({ full: true, ...Object.fromEntries(groups.map((key) => [key, true])) });
/** Paths that do not affect bundled code, tests or static checks. */
const nonBuild = (path) =>
  path.startsWith("docs/") ||
  path.startsWith("images/") ||
  path.startsWith(".agents/") ||
  path.startsWith(".opencode/") ||
  path.startsWith(".vscode/") ||
  path === ".gitignore" ||
  (path.startsWith(".github/") &&
    !path.startsWith(".github/workflows/") &&
    !path.startsWith(".github/actions/")) ||
  (!path.includes("/") && path.endsWith(".md"));

/** Unknown paths and empty diffs deliberately select full validation. */
export function selectChecks(paths) {
  const plan = { full: false, ...Object.fromEntries(groups.map((key) => [key, false])) };
  if (!paths?.length) return fullPlan();
  for (const path of paths) {
    if (nonBuild(path)) continue;
    if (["src/platform.ts", "src/bridge.ts"].includes(path)) return fullPlan();
    if (path.startsWith("crates/") || /^scripts\/smoke-[^/]+\.mjs$/.test(path)) {
      plan.native = true;
    } else if (path === "scripts/setup-kiwi.mjs" || path.startsWith("assets/kiwi/")) {
      plan.native = plan.setup = true;
    } else if (path.startsWith("tests/scripts/")) {
      plan.setup = true;
    } else if (path.startsWith("electron/")) {
      plan.native = plan.electron = plan.frontend = true;
    } else if (path.startsWith("tests/electron/")) {
      plan.electron = true;
    } else if (
      path.startsWith("src/") ||
      path.startsWith("tests/e2e/") ||
      path.startsWith("tests/fixtures/") ||
      /^assets\/[^/]+\.(otf|ttf|txt)$/.test(path)
    ) {
      plan.frontend = true;
    } else {
      // Dependencies, tool configuration, build scripts and CI can affect every layer.
      return fullPlan();
    }
  }
  return plan;
}

export function planForEvent(eventName, ref, event, changedPaths) {
  if (ref?.startsWith("refs/tags/") || !["pull_request", "push"].includes(eventName)) return fullPlan();
  const base = eventName === "pull_request" ? event.pull_request?.base.sha : event.before;
  const head = eventName === "pull_request" ? event.pull_request?.head.sha : event.after;
  if (!/^[a-f0-9]{40}$/.test(base ?? "") || /^0+$/.test(base) || !/^[a-f0-9]{40}$/.test(head ?? ""))
    return fullPlan();
  return selectChecks(changedPaths(`${base}${eventName === "pull_request" ? "..." : ".."}${head}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const plan = planForEvent(process.env.GITHUB_EVENT_NAME, process.env.GITHUB_REF, event, (range) =>
    execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", range], { encoding: "utf8" })
      .split("\0")
      .filter(Boolean),
  );
  const outputs = { run_ci: groups.some((key) => plan[key]), ...plan };
  console.log("Selected CI checks:", outputs);
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    Object.entries(outputs)
      .map(([key, value]) => `${key}=${value}\n`)
      .join(""),
  );
}
