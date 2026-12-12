// Prepare the bundled offline dictionary pack (KRDict Basic Dictionary)
// under resources/dictionaries/, mirroring scripts/setup-kiwi.mjs:
// download a pinned snapshot, verify its checksum, extract, build the pack,
// and only publish readiness once everything is in place.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import lockfile from "proper-lockfile";
import { buildPack } from "./build-dictionary-pack.mjs";
import { downloadArchive, downloadsAllowed, extractArchive } from "./setup-kiwi.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// Pinned Basic Korean Dictionary dump (한국어기초사전 전체 내려받기, JSON).
// Bump these together when refreshing the bundled dictionary; the version
// is the snapshot date embedded in the archive file names.
export const SNAPSHOT = {
  version: "2026-11",
  url: "https://krdict.korean.go.kr/dicBatchDownload?seq=223",
  sha256: "347fe2d225ff2adb48e4ca04fc7ad2004ff4b051b16925b3f43f4d8ce9584adc",
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function prepareDictionary({
  destination = resolve(
    process.env.SORI_DICTIONARY_DESTINATION || join(root, "resources", "dictionaries"),
  ),
  allowDownloads = downloadsAllowed(process.env.SORI_ALLOW_DOWNLOADS),
  snapshot = SNAPSHOT,
  download = downloadArchive,
} = {}) {
  const packName = "krdict-basic.sqlite3";
  const manifestName = "krdict-basic.json";
  await mkdir(destination, { recursive: true });
  const release = await lockfile.lock(destination, {
    lockfilePath: join(destination, ".setup.lock"),
    retries: { retries: 300, factor: 1, minTimeout: 1000, maxTimeout: 1000 },
  });
  const manifestPath = join(destination, manifestName);
  const packPath = join(destination, packName);
  const staging = join(destination, ".setup");
  try {
    let ready;
    try {
      ready = JSON.parse(await readFile(manifestPath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
    if (
      ready?.version === snapshot.version &&
      ready?.packId === "krdict-basic" &&
      (await isFile(packPath)) &&
      ready.sha256 ===
        createHash("sha256")
          .update(await readFile(packPath))
          .digest("hex")
    ) {
      console.log(`Offline dictionary ${snapshot.version} already prepared.`);
      return;
    }
    if (!allowDownloads) {
      throw new Error(
        "Offline dictionary pack is missing or outdated. Enable SORI_ALLOW_DOWNLOADS " +
          "or supply a prepared pack in SORI_DICTIONARY_DESTINATION.",
      );
    }
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    const archive = join(staging, "krdict-basic.zip");
    console.log(`Downloading Basic Korean Dictionary snapshot ${snapshot.version}`);
    await download(snapshot.url, archive, snapshot.sha256);
    const extracted = await extractArchive(archive);
    const manifest = buildPack({
      inputDir: extracted,
      outPath: join(staging, packName),
      version: snapshot.version,
      packId: "krdict-basic",
    });
    // Publish the pack before its manifest so an interrupted run never
    // leaves a manifest describing a pack that is not there yet.
    await rename(join(staging, packName), packPath);
    await writeFile(`${manifestPath}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(`${manifestPath}.tmp`, manifestPath);
    console.log(
      `Prepared offline dictionary ${manifest.version}: ${manifest.entries} entries → ${packPath}`,
    );
  } finally {
    try {
      await rm(staging, { recursive: true, force: true });
      await rm(`${manifestPath}.tmp`, { force: true });
    } finally {
      await release();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  prepareDictionary().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
