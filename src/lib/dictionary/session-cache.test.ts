import { describe, it, expect, vi } from "vitest";
import { DictionarySessionCache } from "./session-cache";
import type { Response } from "../../envelope";
import type { DictionaryDefinition } from "./lookup";
const ok: Response<DictionaryDefinition[]> = { ok: true, data: [], error: "" };
describe("reading-session dictionary cache", () => {
  it("shares in-flight requests and reuses successful results including empty ones", async () => {
    const cache = new DictionarySessionCache();
    let resolve!: (value: Response<DictionaryDefinition[]>) => void;
    const fetch = vi.fn(
      () => new Promise<Response<DictionaryDefinition[]>>((done) => (resolve = done)),
    );
    const first = cache.load("-면", "offline", "EC", fetch);
    expect(cache.load("-면", "offline", "EC", fetch)).toBe(first);
    resolve(ok);
    await first;
    await cache.load("-면", "offline", "EC", fetch);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("keeps errors retryable and separates providers and POS", async () => {
    const cache = new DictionarySessionCache();
    const fail = vi.fn(() => Promise.resolve({ ...ok, ok: false, error: "offline" }));
    await cache.load("말", "offline", "NNG", fail);
    await cache.load("말", "offline", "NNG", fail);
    expect(fail).toHaveBeenCalledTimes(2);
    const fetch = vi.fn(() => Promise.resolve(ok));
    await cache.load("말", "offline", "NNG", fetch);
    await cache.load("말", "offline:en-wiktionary", "NNG", fetch);
    await cache.load("말", "offline:en-wiktionary", "VX", fetch);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("clears on session end and cannot be repopulated by an old pending request", async () => {
    const cache = new DictionarySessionCache();
    let resolve!: (value: Response<DictionaryDefinition[]>) => void;
    const old = cache.load(
      "학교",
      "offline:en-wiktionary",
      undefined,
      () => new Promise((done) => (resolve = done)),
    );
    cache.clear();
    resolve(ok);
    await old;
    const fetch = vi.fn(() => Promise.resolve(ok));
    await cache.load("학교", "offline:en-wiktionary", undefined, fetch);
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("evicts the least recently used entries", async () => {
    const cache = new DictionarySessionCache(2);
    const fetch = vi.fn(() => Promise.resolve(ok));
    for (const term of ["가", "나", "가", "다", "나"])
      await cache.load(term, "offline:en-wiktionary", undefined, fetch);
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
