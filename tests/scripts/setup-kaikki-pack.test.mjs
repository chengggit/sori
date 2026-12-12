import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { prepareKaikkiPack, SNAPSHOT } from "../../scripts/setup-kaikki-pack.mjs";

test("prepared Kaikki pack is reused without downloading", async () => {
  const destination = mkdtempSync(join(tmpdir(), "sori-kaikki-setup-"));
  try {
    const packBytes = Buffer.from("fake-pack-bytes");
    const sha256 = createHash("sha256").update(packBytes).digest("hex");
    writeFileSync(join(destination, "en-wiktionary.sqlite3"), packBytes);
    writeFileSync(
      join(destination, "en-wiktionary.json"),
      JSON.stringify({
        packId: "en-wiktionary",
        formatVersion: 1,
        version: SNAPSHOT.version,
        sha256,
      }),
    );
    await prepareKaikkiPack({
      destination,
      allowDownloads: false,
      snapshot: { ...SNAPSHOT, packSha256: sha256 },
      download: async () => {
        throw new Error("must not download");
      },
    });
    assert.equal(readFileSync(join(destination, "en-wiktionary.sqlite3"), "utf8"), "fake-pack-bytes");
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});

test("missing Kaikki pack without downloads enabled fails with guidance", async () => {
  const destination = mkdtempSync(join(tmpdir(), "sori-kaikki-setup-"));
  try {
    await assert.rejects(
      prepareKaikkiPack({ destination, allowDownloads: false }),
      /SORI_ALLOW_DOWNLOADS/,
    );
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});
