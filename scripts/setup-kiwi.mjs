import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { copyFile, cp, mkdir, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import unzipper from "unzipper";
import lockfile from "proper-lockfile";
import { x as extractTar } from "tar";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const version = "0.24.0";
const releases = `https://github.com/bab2min/Kiwi/releases/download/v${version}`;
const targets = {
  "linux-x64": {
    archive: "lnx_x86_64",
    sha256: "577768800258154da5fe6665081c73dafd6a0c39c8e091325d2b2bef8b5fb5d8",
  },
  "linux-arm64": {
    archive: "lnx_aarch64",
    sha256: "431fafce1bafc7bf5a4abcf7d306321df47cb4daabb9e8e16d40bb528a432fac",
  },
  "darwin-x64": {
    archive: "mac_x86_64",
    sha256: "98d64a1fd7acd409bb4b26889fa67355ed569e8be3568f731c3f3e27eb45a5f6",
  },
  "darwin-arm64": {
    archive: "mac_arm64",
    sha256: "87eda17f319c371824d5a2cc2e497eda6327ba3ddbf08a018db967f61ddbe48d",
  },
  "win32-x64": {
    archive: "win_x64",
    sha256: "d876d04cfff71dd4042f6964e1b950378fcb306234ac0258c4020cd23d9c4204",
  },
};
const modelHash = "33188ba932bba4717bad5244bbec0ef8b1c9cbb47e26e68394a7976d8d779083";

export function downloadsAllowed(value) {
  return value === undefined || !/^(|0|off|no|false|n|ignore|notfound|.*-notfound)$/i.test(value);
}

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

// Stream large model archives to disk rather than keeping them in memory.
export async function downloadArchive(url, archive, expectedHash) {
  const controller = new AbortController();
  const totalTimeout = setTimeout(() => controller.abort(), 600_000);
  let idleTimeout;
  const resetIdle = () => {
    clearTimeout(idleTimeout);
    idleTimeout = setTimeout(() => controller.abort(), 60_000);
  };
  try {
    resetIdle();
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Download failed for ${url}: HTTP ${response.status}`);
    }
    const hash = createHash("sha256");
    await pipeline(
      response.body,
      async function* (chunks) {
        for await (const chunk of chunks) {
          resetIdle();
          hash.update(chunk);
          yield chunk;
        }
      },
      createWriteStream(archive),
      { signal: controller.signal },
    );
    if (hash.digest("hex") !== expectedHash) {
      throw new Error(`Checksum mismatch for ${url}.`);
    }
  } catch (error) {
    await rm(archive, { force: true });
    throw error;
  } finally {
    clearTimeout(totalTimeout);
    clearTimeout(idleTimeout);
  }
}

async function downloadAndExtract(name, expectedHash, staging) {
  console.log(`Downloading ${name}`);
  const archive = join(staging, name);
  await downloadArchive(`${releases}/${name}`, archive, expectedHash);
  return extractArchive(archive);
}

export async function extractArchive(archive) {
  const extraction = `${archive}-extracted`;
  await mkdir(extraction);
  if (archive.endsWith(".zip")) {
    const directory = await unzipper.Open.file(archive);
    await directory.extract({ path: extraction });
  } else {
    // Kiwi macOS releases chain dylib symlinks. Extract regular entries first:
    // node-tar rejects creating a symlink whose target is already a symlink.
    const links = [];
    await extractTar({
      file: archive,
      cwd: extraction,
      strict: true,
      filter: (path, entry) => {
        if (entry.type !== "SymbolicLink") return true;
        links.push({ path, target: entry.linkpath });
        return false;
      },
    });
    for (const { path, target } of links) {
      const link = resolve(extraction, path);
      for (const candidate of [link, resolve(dirname(link), target)]) {
        const local = relative(extraction, candidate);
        if (
          local === ".." ||
          local.startsWith("../") ||
          local.startsWith("..\\") ||
          isAbsolute(local)
        ) {
          throw new Error("Kiwi archive symlink escapes extraction directory.");
        }
      }
      await symlink(target, link);
    }
  }
  return extraction;
}

export async function prepareKiwi({
  destination = resolve(process.env.KIWI_DESTINATION || join(root, "resources", "kiwi")),
  platform = process.platform,
  arch = process.arch,
  allowDownloads = downloadsAllowed(process.env.SORI_ALLOW_DOWNLOADS),
  download = downloadAndExtract,
} = {}) {
  const target = `${platform}-${arch}`;
  const asset = targets[target];
  if (!asset) throw new Error(`Kiwi setup does not support ${target}.`);
  const library =
    platform === "win32" ? "kiwi.dll" : platform === "darwin" ? "libkiwi.dylib" : "libkiwi.so";
  await mkdir(destination, { recursive: true });
  // Heartbeats allow abandoned locks to recover after a crash. Wait up to five minutes.
  const release = await lockfile.lock(destination, {
    lockfilePath: join(destination, ".setup.lock"),
    retries: { retries: 300, factor: 1, minTimeout: 1000, maxTimeout: 1000 },
  });
  const marker = join(destination, "ready.json");
  const staging = join(destination, ".setup");
  const required = [join("lib", library), "models/cong/base/sj.morph", "models/cong/base/cong.mdl"];
  try {
    for (const name of ["Kiwi", "kiwi-rs"]) {
      await copyFile(
        join(root, "assets", "kiwi", `${name}-LICENSE`),
        join(destination, `LICENSE-${name}`),
      );
    }
    let ready;
    try {
      ready = JSON.parse(await readFile(marker, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
    if (
      ready?.version === version &&
      ready.target === target &&
      (await Promise.all(required.map((path) => isFile(join(destination, path))))).every(Boolean)
    ) {
      console.log(`Kiwi ${version} resources already prepared for ${target}.`);
      return;
    }
    if (!allowDownloads) {
      throw new Error(
        "Kiwi resources are missing or outdated. Enable SORI_ALLOW_DOWNLOADS or supply prepared resources in KIWI_DESTINATION.",
      );
    }
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging);
    const extension = platform === "win32" ? "zip" : "tgz";
    const native = await download(
      `kiwi_${asset.archive}_v${version}.${extension}`,
      asset.sha256,
      staging,
    );
    const model = await download(`kiwi_model_v${version}_base.tgz`, modelHash, staging);
    const sources = [join(native, required[0]), ...required.slice(1).map((path) => join(model, path))];
    for (const path of sources) {
      if (!(await isFile(path))) throw new Error(`Kiwi archive is missing ${path}.`);
    }
    // Keep existing resources until both archives are verified; publish readiness last.
    await rm(marker, { force: true });
    await mkdir(join(destination, "lib"), { recursive: true });
    await cp(sources[0], join(destination, required[0]), { dereference: true });
    await cp(join(model, "models"), join(destination, "models"), {
      recursive: true,
      dereference: true,
    });
    await writeFile(`${marker}.tmp`, `${JSON.stringify({ version, target }, null, 2)}\n`);
    await rename(`${marker}.tmp`, marker);
    console.log(`Prepared Kiwi ${version} for ${target} in ${destination}`);
  } finally {
    try {
      await rm(staging, { recursive: true, force: true });
      await rm(`${marker}.tmp`, { force: true });
    } finally {
      await release();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  prepareKiwi().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
