import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { c as createTar } from "tar";
import {
  downloadArchive,
  downloadsAllowed,
  extractArchive,
  prepareKiwi,
} from "../../scripts/setup-kiwi.mjs";

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), "sori-kiwi-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function put(root, path, content = "fixture") {
  const file = join(root, path);
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, content);
}

function fixtureDownload(library, calls, omitModel = false) {
  return async (name, hash, staging) => {
    calls.push({ name, hash });
    const dir = join(staging, name);
    await mkdir(dir);
    if (name.startsWith("kiwi_model")) {
      await put(dir, "models/cong/base/sj.morph");
      if (!omitModel) await put(dir, "models/cong/base/cong.mdl");
    } else {
      await put(dir, `lib/${library}`);
    }
    return dir;
  };
}

const platforms = [
  ["linux", "x64", "lnx_x86_64", "libkiwi.so"],
  ["linux", "arm64", "lnx_aarch64", "libkiwi.so"],
  ["darwin", "x64", "mac_x86_64", "libkiwi.dylib"],
  ["darwin", "arm64", "mac_arm64", "libkiwi.dylib"],
  ["win32", "x64", "win_x64", "kiwi.dll"],
];
for (const [platform, arch, archive, library] of platforms) {
  test(`prepares and reuses resources offline for ${platform}-${arch}`, async (t) => {
    const destination = await temporary(t);
    const calls = [];
    const options = { destination, platform, arch, download: fixtureDownload(library, calls) };
    await prepareKiwi(options);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].name, `kiwi_${archive}_v0.24.0.${platform === "win32" ? "zip" : "tgz"}`);
    assert.match(calls[0].hash, /^[a-f0-9]{64}$/);
    assert.deepEqual(JSON.parse(await readFile(join(destination, "ready.json"))), {
      version: "0.24.0",
      target: `${platform}-${arch}`,
    });
    assert.equal(await readFile(join(destination, "lib", library), "utf8"), "fixture");
    assert.ok((await stat(join(destination, "LICENSE-Kiwi"))).size > 0);
    await prepareKiwi({ ...options, allowDownloads: false });
    assert.equal(calls.length, 2);
    await rm(join(destination, "models/cong/base/cong.mdl"));
    await assert.rejects(prepareKiwi({ ...options, allowDownloads: false }), /missing or outdated/);
    assert.equal(calls.length, 2);
  });
}

test("offline flags and unsupported targets", async (t) => {
  for (const flag of ["", "OFF", "false", "0", "no"]) assert.equal(downloadsAllowed(flag), false);
  for (const flag of [undefined, "ON", "true", "1"]) assert.equal(downloadsAllowed(flag), true);
  const destination = await temporary(t);
  await assert.rejects(
    prepareKiwi({ destination, platform: "win32", arch: "arm64" }),
    /does not support/,
  );
  for (const ready of ["broken json", '{"version":"old","target":"linux-x64"}']) {
    await put(destination, "ready.json", ready);
    await assert.rejects(prepareKiwi({ destination, allowDownloads: false }), /missing or outdated/);
  }
});

test("failed preparation preserves existing resources and releases its lock", async (t) => {
  const destination = await temporary(t);
  await put(destination, "ready.json", "old marker");
  await put(destination, "lib/libkiwi.so", "old library");
  const options = { destination, platform: "linux", arch: "x64" };
  await assert.rejects(
    prepareKiwi({ ...options, download: fixtureDownload("libkiwi.so", [], true) }),
    /archive is missing/,
  );
  assert.equal(await readFile(join(destination, "ready.json"), "utf8"), "old marker");
  assert.equal(await readFile(join(destination, "lib/libkiwi.so"), "utf8"), "old library");
  await assert.rejects(stat(join(destination, ".setup")), { code: "ENOENT" });
  await prepareKiwi({ ...options, download: fixtureDownload("libkiwi.so", []) });
});

test("concurrent preparations only download once", async (t) => {
  const destination = await temporary(t);
  const calls = [];
  const options = {
    destination,
    platform: "linux",
    arch: "x64",
    download: fixtureDownload("libkiwi.so", calls),
  };
  await Promise.all([prepareKiwi(options), prepareKiwi(options)]);
  assert.equal(calls.length, 2);
});

test("downloads verify checksums and discard failed payloads", async (t) => {
  const destination = await temporary(t);
  // Keep the transport deterministic and offline; exercise real streaming and hashing.
  t.mock.method(
    globalThis,
    "fetch",
    async (url) => new Response("archive bytes", { status: url.endsWith("/missing") ? 404 : 200 }),
  );
  const url = "https://example.test/archive";
  const archive = join(destination, "archive");
  const hash = createHash("sha256").update("archive bytes").digest("hex");
  await downloadArchive(url, archive, hash);
  assert.equal(await readFile(archive, "utf8"), "archive bytes");
  await assert.rejects(downloadArchive(url, archive, "wrong hash"), /Checksum mismatch/);
  await assert.rejects(stat(archive), { code: "ENOENT" });
  await assert.rejects(downloadArchive(`${url}/missing`, archive, hash), /HTTP 404/);
  await assert.rejects(stat(archive), { code: "ENOENT" });
});

test("extracts tgz and Windows zip archives without external tools", async (t) => {
  const destination = await temporary(t);
  await put(destination, "input/lib/libkiwi.so");
  const tgz = join(destination, "native.tgz");
  await createTar({ file: tgz, cwd: join(destination, "input"), gzip: true }, ["lib"]);
  const native = await extractArchive(tgz);
  assert.equal(await readFile(join(native, "lib/libkiwi.so"), "utf8"), "fixture");
  const zip = join(destination, "native.zip");
  // Minimal ZIP containing lib/kiwi.dll, with the same directory layout as Kiwi releases.
  await writeFile(
    zip,
    Buffer.from(
      "UEsDBBQAAAAAAF2Gfl3uQOUFBwAAAAcAAAAMAAAAbGliL2tpd2kuZGxsZml4dHVyZVBLAQIUAxQAAAAAAF2Gfl3uQOUFBwAAAAcAAAAMAAAAAAAAAAAAAACAAQAAAABsaWIva2l3aS5kbGxQSwUGAAAAAAEAAQA6AAAAMQAAAAAA",
      "base64",
    ),
  );
  const windows = await extractArchive(zip);
  assert.equal(await readFile(join(windows, "lib/kiwi.dll"), "utf8"), "fixture");
});

test("extracts chained macOS library symlinks", { skip: process.platform === "win32" }, async (t) => {
  const destination = await temporary(t);
  const input = join(destination, "input");
  await put(input, "lib/libkiwi.0.24.0.dylib");
  await symlink("libkiwi.0.24.0.dylib", join(input, "lib/libkiwi.0.dylib"));
  await symlink("libkiwi.0.dylib", join(input, "lib/libkiwi.dylib"));
  const archive = join(destination, "mac.tgz");
  await createTar({ file: archive, cwd: input, gzip: true }, [
    "lib/libkiwi.0.dylib",
    "lib/libkiwi.dylib",
    "lib/libkiwi.0.24.0.dylib",
  ]);
  const extracted = await extractArchive(archive);
  assert.equal(await readFile(join(extracted, "lib/libkiwi.dylib"), "utf8"), "fixture");
});
