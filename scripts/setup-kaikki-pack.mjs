// Prepare the bundled English Wiktionary dictionary pack under
// resources/dictionaries/, mirroring scripts/setup-dictionary.mjs: download
// the pinned kaikki.org snapshot, verify its checksum, build the pack,
// verify the pack hash against the catalogued value, and publish
// atomically. The pack ships inside every installer next to the KRDict
// pack and is enabled by default as the fallback dictionary.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGunzip } from "node:zlib";
import lockfile from "proper-lockfile";
import { buildPack } from "./build-kaikki-pack.mjs";
import { downloadArchive, downloadsAllowed } from "./setup-kiwi.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// Pinned kaikki.org English-edition Korean extract (enwiktionary 2026-10-01
// dump, extracted 2026-10-30) and the pack built from it. Bump these
// together when refreshing the downloadable dictionary; the pack hash must
// match src/lib/dictionary/pack-catalog.ts.
export const SNAPSHOT = {
  version: "2026-10",
  url: "https://kaikki.org/dictionary/Korean/kaikki.org-dictionary-Korean.jsonl.gz",
  sha256: "2bf0aeac466458f2621e0ecfdd72b7b5b00a90c0e775443d55d369d6dab5ea83",
  packSha256: "d376447fa811374951e6001260a5d9c9f85264774067c540c97ee8908511cb2c",
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function prepareKaikkiPack({
  destination = resolve(
    process.env.SORI_KAIKKI_PACK_DESTINATION || join(root, "resources", "dictionaries"),
  ),
  allowDownloads = downloadsAllowed(process.env.SORI_ALLOW_DOWNLOADS),
  snapshot = SNAPSHOT,
  download = downloadArchive,
} = {}) {
  const packName = "en-wiktionary.sqlite3";
  const manifestName = "en-wiktionary.json";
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
      ready?.packId === "en-wiktionary" &&
      ready?.sha256 === snapshot.packSha256 &&
      (await isFile(packPath)) &&
      ready.sha256 ===
        createHash("sha256")
          .update(await readFile(packPath))
          .digest("hex")
    ) {
      console.log(`English Wiktionary pack ${snapshot.version} already prepared.`);
      return;
    }
    if (!allowDownloads) {
      throw new Error(
        "English Wiktionary pack is missing or outdated. Enable SORI_ALLOW_DOWNLOADS " +
          "or supply a prepared pack in SORI_KAIKKI_PACK_DESTINATION.",
      );
    }
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    const archive = join(staging, "kaikki-korean.jsonl.gz");
    console.log(`Downloading English Wiktionary Korean snapshot ${snapshot.version}`);
    await download(snapshot.url, archive, snapshot.sha256);
    const jsonl = join(staging, "kaikki-korean.jsonl");
    await pipeline(createReadStream(archive), createGunzip(), createWriteStream(jsonl));
    const manifest = await buildPack({
      inputPath: jsonl,
      outPath: join(staging, packName),
      version: snapshot.version,
      packId: "en-wiktionary",
    });
    if (manifest.sha256 !== snapshot.packSha256) {
      throw new Error(
        `Built pack hash ${manifest.sha256} does not match catalogued ${snapshot.packSha256}. ` +
          "Update SNAPSHOT.packSha256 and pack-catalog.ts together.",
      );
    }
    await rename(join(staging, packName), packPath);
    await writeFile(`${manifestPath}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(`${manifestPath}.tmp`, manifestPath);
    console.log(
      `Prepared English Wiktionary pack ${manifest.version}: ${manifest.entries} entries → ${packPath}`,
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
  prepareKaikkiPack().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
