import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("../../platform", () => ({ platform: { invoke: vi.fn() } }));
import { platform } from "../../platform";
import type { KoreanToken } from "./tokenization";

// The mocked bridge is a function property, not a method that needs a receiver.
// eslint-disable-next-line @typescript-eslint/unbound-method
const invoke = vi.mocked(platform.invoke);
const storage = new Map<string, string>();
const key = "sori-token-cache";

function storedCache(): Record<string, unknown> {
  return JSON.parse(storage.get(key)!) as Record<string, unknown>;
}
const tokens: KoreanToken[] = [
  {
    form: "학교",
    tag: "NNG",
    surface: "학교",
    start: 0,
    end: 2,
    wordIndex: 0,
    sentenceIndex: 0,
  },
];
beforeEach(() => {
  vi.resetModules();
  invoke.mockReset();
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => storage.set(name, value),
  });
  invoke.mockResolvedValue({ ok: true, data: [], error: "" });
});
afterEach(() => vi.unstubAllGlobals());

it.each(["constructor", "toString", "__proto__"])(
  "analyzes and round-trips literal text %s",
  async (text) => {
    const { tokenizeText } = await import("./tokenization");
    expect(await tokenizeText(text)).toEqual([]);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("analyzeText", { text });
    const saved = storedCache();
    expect(Object.hasOwn(saved, text)).toBe(true);
    expect(saved[text]).toEqual([]);
    vi.resetModules();
    invoke.mockClear();
    const reloaded = await import("./tokenization");
    expect(await reloaded.tokenizeText(text)).toEqual([]);
    expect(invoke).not.toHaveBeenCalled();
  },
);

it("reuses valid cached tokens, including empty results, without native access", async () => {
  storage.set(key, JSON.stringify({ 학교: tokens, plain: [] }));
  const { tokenizeText } = await import("./tokenization");
  expect(await tokenizeText("학교")).toEqual(tokens);
  expect(await tokenizeText("plain")).toEqual([]);
  expect(invoke).not.toHaveBeenCalled();
});

it.each([
  null,
  true,
  "invalid",
  {},
  ["invalid"],
  [{ form: "학교" }],
  [{ ...tokens[0], end: 99 }],
  [{ ...tokens[0], start: -1 }],
  [{ ...tokens[0], start: 2, end: 1 }],
  [{ ...tokens[0], wordIndex: 0.5 }],
])("replaces malformed cached tokens (%j) with real analysis", async (invalid) => {
  storage.set(key, JSON.stringify({ 학교: invalid }));
  invoke.mockResolvedValue({ ok: true, data: tokens, error: "" });
  const { tokenizeText } = await import("./tokenization");
  expect(await tokenizeText("학교")).toEqual(tokens);
  expect(invoke).toHaveBeenCalledExactlyOnceWith("analyzeText", { text: "학교" });
  expect(storedCache().학교).toEqual(tokens);
});

it.each(["null", "[]", '"string"', "broken json"])(
  "recovers from an invalid cache root: %s",
  async (root) => {
    storage.set(key, root);
    const { tokenizeText } = await import("./tokenization");
    expect(await tokenizeText("학교")).toEqual([]);
    expect(invoke).toHaveBeenCalledOnce();
    expect(JSON.parse(storage.get(key)!)).toEqual({ 학교: [] });
  },
);

it("does not cache failed analysis and permits retry", async () => {
  invoke.mockResolvedValueOnce({ ok: false, data: null, error: "Unavailable" });
  const { tokenizeText } = await import("./tokenization");
  await expect(tokenizeText("학교")).rejects.toThrow("Unavailable");
  expect(storage.has(key)).toBe(false);
  expect(await tokenizeText("학교")).toEqual([]);
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("keeps analysis working when persistent storage is unavailable", async () => {
  vi.stubGlobal("localStorage", {
    getItem() {
      throw new Error("unavailable");
    },
    setItem() {
      throw new Error("unavailable");
    },
  });
  const { tokenizeText } = await import("./tokenization");
  expect(await tokenizeText("학교")).toEqual([]);
  expect(await tokenizeText("학교")).toEqual([]);
  expect(invoke).toHaveBeenCalledOnce();
});
