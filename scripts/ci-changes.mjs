import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
let runCI = true;
const eventName = process.env.GITHUB_EVENT_NAME;
const tagged = process.env.GITHUB_REF?.startsWith("refs/tags/");
if (!tagged && ["pull_request", "push"].includes(eventName)) {
  const base = eventName === "pull_request" ? event.pull_request.base.sha : event.before;
  const head = eventName === "pull_request" ? event.pull_request.head.sha : event.after;
  // Missing history (including a new branch) conservatively runs full validation.
  if (/^[a-f0-9]{40}$/.test(base ?? "") && !/^0+$/.test(base) && /^[a-f0-9]{40}$/.test(head ?? "")) {
    const range = `${base}${eventName === "pull_request" ? "..." : ".."}${head}`;
    const paths = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", range], {
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);
    // Restrict the exemption to documentation locations. Renames include both paths.
    const documentation = (path) =>
      path.startsWith("docs/") ||
      (!path.includes("/") && path.endsWith(".md")) ||
      (path.startsWith(".github/releases/") && path.endsWith(".md"));
    runCI = paths.length === 0 || !paths.every(documentation);
  }
}
console.log(
  runCI ? "Running full validation." : "Only documentation changed; skipping builds and tests.",
);
appendFileSync(process.env.GITHUB_OUTPUT, `run_ci=${runCI}\n`);
