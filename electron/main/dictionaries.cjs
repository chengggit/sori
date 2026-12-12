const { app } = require("electron");
const { createHash } = require("node:crypto");
const { createWriteStream } = require("node:fs");
const { mkdir, rename, rm } = require("node:fs/promises");
const { join } = require("node:path");

const PACK_ID = /^[a-z0-9-]+$/;

function dictionariesDir() {
  return join(app.getPath("userData"), "dictionaries");
}

function assertPackId(packId) {
  if (typeof packId !== "string" || !PACK_ID.test(packId)) {
    throw new Error("Invalid dictionary pack.");
  }
  return packId;
}

module.exports = function registerDictionaries(handle) {
  const downloads = new Map();

  handle("dictionaries:download", async (event, payload = {}) => {
    const packId = assertPackId(payload.packId);
    const url = payload.url;
    const expectedSha256 = payload.sha256;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error("Invalid dictionary download URL.");
    }
    if (parsed.protocol !== "https:" || !parsed.hostname) {
      throw new Error("Dictionary downloads require an HTTPS URL.");
    }
    if (downloads.has(packId)) throw new Error("This dictionary is already downloading.");
    const controller = new AbortController();
    downloads.set(packId, controller);
    const directory = dictionariesDir();
    const destination = join(directory, `${packId}.sqlite3`);
    const temporary = join(directory, `${packId}.sqlite3.tmp`);
    try {
      await mkdir(directory, { recursive: true });
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok || !response.body) {
        throw new Error(`Download failed (HTTP ${response.status}).`);
      }
      const total = Number(response.headers.get("content-length")) || null;
      const hash = createHash("sha256");
      let received = 0;
      const writer = createWriteStream(temporary);
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        hash.update(value);
        writer.write(value);
        event.sender.send("core:event", {
          name: "dictionary-download",
          payload: { packId, received, total },
        });
      }
      await new Promise((resolveWrite, rejectWrite) => {
        writer.end(resolveWrite);
        writer.on("error", rejectWrite);
      });
      if (expectedSha256 && hash.digest("hex") !== expectedSha256) {
        throw new Error("Downloaded dictionary failed verification.");
      }
      await rename(temporary, destination);
      return { packId, bytes: received };
    } catch (error) {
      await rm(temporary, { force: true });
      if (error?.name === "AbortError") throw new Error("Download cancelled.", { cause: error });
      throw error;
    } finally {
      downloads.delete(packId);
    }
  });

  handle("dictionaries:cancelDownload", (_event, payload = {}) => {
    const packId = assertPackId(payload.packId);
    downloads.get(packId)?.abort();
    return null;
  });

  handle("dictionaries:remove", async (_event, payload = {}) => {
    const packId = assertPackId(payload.packId);
    downloads.get(packId)?.abort();
    await rm(join(dictionariesDir(), `${packId}.sqlite3`), { force: true });
    return null;
  });
};
