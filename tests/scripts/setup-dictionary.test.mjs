import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { prepareDictionary, SNAPSHOT } from "../../scripts/setup-dictionary.mjs";

test("prepared pack is reused without downloading", async () => {
  const destination = mkdtempSync(join(tmpdir(), "sori-dict-setup-"));
  try {
    const packBytes = Buffer.from("fake-pack-bytes");
    writeFileSync(join(destination, "krdict-basic.sqlite3"), packBytes);
    writeFileSync(
      join(destination, "krdict-basic.json"),
      JSON.stringify({
        packId: "krdict-basic",
        formatVersion: 1,
        version: SNAPSHOT.version,
        sha256: createHash("sha256").update(packBytes).digest("hex"),
      }),
    );
    await prepareDictionary({
      destination,
      allowDownloads: false,
      download: async () => {
        throw new Error("must not download");
      },
    });
    assert.equal(readFileSync(join(destination, "krdict-basic.sqlite3"), "utf8"), "fake-pack-bytes");
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});

test("missing pack without downloads enabled fails with guidance", async () => {
  const destination = mkdtempSync(join(tmpdir(), "sori-dict-setup-"));
  try {
    await assert.rejects(
      prepareDictionary({ destination, allowDownloads: false }),
      /SORI_ALLOW_DOWNLOADS/,
    );
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});
