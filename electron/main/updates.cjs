const { app, net } = require("electron");

const RELEASES_API = "https://api.github.com/repos/chengggit/sori/releases/latest";
const RELEASES_PAGE = "https://github.com/chengggit/sori/releases/latest";
const RELEASE_PREFIX = "/chengggit/sori/releases/";
const TIMEOUT_MS = 8000;
const VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)$/i;

function parseVersion(value) {
  if (typeof value !== "string") return null;
  const match = VERSION_PATTERN.exec(value.trim());
  if (!match) return null;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
  return { raw: match[0], normalized: parts.join("."), parts };
}

function compareVersions(latest, current) {
  const left = parseVersion(latest);
  const right = parseVersion(current);
  if (!left || !right) return 0;
  for (let index = 0; index < left.parts.length; index++) {
    const difference = left.parts[index] - right.parts[index];
    if (difference) return Math.sign(difference);
  }
  return 0;
}

function isNewerVersion(latest, current) {
  return compareVersions(latest, current) > 0;
}

function validateReleaseUrl(value) {
  if (typeof value !== "string") return RELEASES_PAGE;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      url.pathname.startsWith(RELEASE_PREFIX)
    ) {
      return url.toString();
    }
  } catch {
    // Fall through to the generic releases page.
  }
  return RELEASES_PAGE;
}

function timeoutError(error) {
  if (error?.name === "AbortError")
    return new Error("The update check timed out. Try again later.", { cause: error });
  return new Error("Couldn't check for updates. Check your connection and try again.", {
    cause: error,
  });
}

async function checkForUpdates({ fetchImpl = net.fetch, currentVersion = app.getVersion() } = {}) {
  const current = parseVersion(currentVersion);
  if (!current) throw new Error("Could not determine the current app version.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let response;
    try {
      response = await fetchImpl(RELEASES_API, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `Sori/${current.normalized}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: controller.signal,
      });
    } catch (error) {
      throw timeoutError(error);
    }
    if (response.status === 403) throw new Error("GitHub is limiting update checks. Try again later.");
    if (response.status === 404) throw new Error("No published release was found.");
    if (!response.ok) throw new Error("Couldn't check for updates. Try again later.");
    let release;
    try {
      release = await response.json();
    } catch (error) {
      if (error?.name === "AbortError") throw timeoutError(error);
      throw new Error("Couldn't read the update information.", { cause: error });
    }
    const latest = parseVersion(release?.tag_name);
    if (!latest) throw new Error("The latest release has an invalid version tag.");
    return {
      currentVersion: current.normalized,
      latestVersion: latest.normalized,
      updateAvailable: isNewerVersion(latest.normalized, current.normalized),
      releaseUrl: validateReleaseUrl(release?.html_url),
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  checkForUpdates,
  compareVersions,
  isNewerVersion,
  parseVersion,
  validateReleaseUrl,
  RELEASES_API,
  RELEASES_PAGE,
  TIMEOUT_MS,
};
