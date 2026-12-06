import { platform } from "../../platform";

/** Analyzed morpheme form. Conjugated forms can differ from the surface. */
export type KoreanToken = {
  form: string;
  tag: string;
  surface: string;
  /** UTF-16 offsets into the original text, suitable for text.slice(start, end). */
  start: number;
  end: number;
  wordIndex: number;
  sentenceIndex: number;
};

const storageKey = "sori-token-cache";
const memoryCache = new Map<string, KoreanToken[]>();
const maxEntries = 80;

function readPersistentCache(): Record<string, unknown> {
  // Passage text is arbitrary: keys such as "constructor" and "__proto__" are data.
  const cache = Object.create(null) as Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) Object.assign(cache, value);
  } catch {
    // Malformed or unavailable storage is a cache miss, not an analysis failure.
  }
  return cache;
}

function validIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validCachedTokens(value: unknown, length: number): value is KoreanToken[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const token = item as Record<string, unknown>;
      return (
        typeof token.form === "string" &&
        typeof token.tag === "string" &&
        typeof token.surface === "string" &&
        validIndex(token.start) &&
        validIndex(token.end) &&
        token.start <= token.end &&
        token.end <= length &&
        validIndex(token.wordIndex) &&
        validIndex(token.sentenceIndex)
      );
    })
  );
}

function writePersistentCache(cache: Record<string, unknown>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cache));
  } catch {
    // Analysis still works when storage is unavailable or full.
  }
}

/** Analyze up to 16 KiB of Korean text with the bundled offline Kiwi analyzer. */
export async function tokenizeText(text: string): Promise<KoreanToken[]> {
  if (!text.trim()) return [];
  // Full text as key: the old FNV-1a + length key could collide across passages.
  const key = text;
  const memory = memoryCache.get(key);
  if (memory) return memory;

  const persistent = readPersistentCache()[key];
  if (validCachedTokens(persistent, text.length)) {
    memoryCache.set(key, persistent);
    return persistent;
  }

  const reply = await platform.invoke<KoreanToken[]>("analyzeText", { text });
  if (!reply.ok) throw new Error(reply.error || "Korean analysis failed.");
  const tokens = reply.data ?? [];

  memoryCache.delete(key);
  memoryCache.set(key, tokens);
  while (memoryCache.size > maxEntries) memoryCache.delete(memoryCache.keys().next().value!);

  const cache = readPersistentCache();
  cache[key] = tokens;
  const keys = Object.keys(cache);
  for (const oldKey of keys.slice(0, Math.max(0, keys.length - maxEntries))) delete cache[oldKey];
  writePersistentCache(cache);
  return tokens;
}
