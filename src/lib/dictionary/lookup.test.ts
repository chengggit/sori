import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../platform", () => ({ platform: { invoke: vi.fn() } }));
import { platform } from "../../platform";
import type { Response } from "../../envelope";
import {
  enabledProviders,
  lookupWithFallback,
  normalizeDictionarySettings,
  normalizeSourceUrl,
  saveDictionaryOrder,
  type DictionaryDefinition,
  type DictionaryProvider,
} from "./lookup";

// The mocked bridge is a function property, not a method that needs a receiver.
// eslint-disable-next-line @typescript-eslint/unbound-method
const invoke = vi.mocked(platform.invoke);

type Reply = Response<DictionaryDefinition[]>;
const definition = (text: string, partOfSpeech = "Noun"): DictionaryDefinition => ({
  term: "학교",
  partOfSpeech,
  text,
  sourceUrl: "https://example.test/entry",
});
const ok = (data: DictionaryDefinition[]): Reply => ({ ok: true, data, error: "" });
const fail = (error: string): Reply => ({ ok: false, data: null, error });

/** Route invoke replies by provider id; each provider gets a reply queue. */
function routeByProvider(queues: Record<string, Reply[]>) {
  invoke.mockImplementation((_command: string, payload?: Record<string, unknown>) => {
    const provider = typeof payload?.provider === "string" ? payload.provider : "";
    const queue = queues[provider];
    if (!queue?.length) throw new Error(`unexpected lookup for ${provider}`);
    return Promise.resolve(queue.shift()!);
  });
}

beforeEach(() => {
  invoke.mockReset();
});

describe("lookupWithFallback chain", () => {
  it("stops at the first provider with definitions", async () => {
    routeByProvider({ offline: [ok([definition("school")])] });
    const reply = await lookupWithFallback("학교", ["offline", "offline:en-wiktionary"]);
    expect(reply.data?.[0].text).toBe("school");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("advances past empty results and errors in order", async () => {
    routeByProvider({
      offline: [ok([])],
      "offline:en-wiktionary": [ok([definition("school")])],
    });
    const reply = await lookupWithFallback("학교", ["offline", "offline:en-wiktionary"]);
    expect(reply.data?.[0].text).toBe("school");
    expect(invoke.mock.calls.map((call) => call[1]?.provider)).toEqual([
      "offline",
      "offline:en-wiktionary",
    ]);

    invoke.mockClear();
    routeByProvider({
      offline: [fail("pack missing")],
      "offline:en-wiktionary": [ok([definition("school")])],
    });
    const retry = await lookupWithFallback("학교", ["offline", "offline:en-wiktionary"]);
    expect(retry.data?.[0].text).toBe("school");
    expect(invoke.mock.calls.map((call) => call[1]?.provider)).toEqual([
      "offline",
      "offline:en-wiktionary",
    ]);
  });

  it("advances when POS filtering empties a result", async () => {
    routeByProvider({
      offline: [ok([definition("some noun", "Noun")])],
      "offline:en-wiktionary": [ok([definition("an ending", "Ending")])],
    });
    const reply = await lookupWithFallback("겠", ["offline", "offline:en-wiktionary"], "EF");
    expect(reply.data?.[0].text).toBe("an ending");
  });

  it("returns the last error when every provider fails", async () => {
    routeByProvider({ offline: [fail("pack missing")], "offline:en-wiktionary": [fail("503")] });
    const reply = await lookupWithFallback("학교", ["offline", "offline:en-wiktionary"]);
    expect(reply).toEqual(fail("503"));
  });

  it("returns an empty result when no provider is enabled", async () => {
    const reply = await lookupWithFallback("학교", []);
    expect(reply).toEqual({ ok: true, data: [], error: "" });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("respects the total time budget between providers", async () => {
    routeByProvider({ offline: [ok([])], "offline:en-wiktionary": [ok([definition("school")])] });
    const reply = await lookupWithFallback(
      "학교",
      ["offline", "offline:en-wiktionary"],
      undefined,
      undefined,
      0,
    );
    expect(reply.data).toEqual([]);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("retries the hyphenated term for prefinal endings within one provider", async () => {
    const seen: string[] = [];
    invoke.mockImplementation((_command: string, payload?: Record<string, unknown>) => {
      const term = typeof payload?.term === "string" ? payload.term : "";
      seen.push(term);
      return Promise.resolve(ok(term.endsWith("-") ? [definition("will", "Ending")] : []));
    });
    const reply = await lookupWithFallback("겠", ["offline"], "EP");
    expect(seen).toEqual(["겠", "겠-"]);
    expect(reply.data?.[0].text).toBe("will");
  });
});

describe("saveDictionaryOrder", () => {
  it("sends plain copies of the provider arrays across the bridge", async () => {
    invoke.mockResolvedValue({ ok: true, data: null, error: "" });
    const order: DictionaryProvider[] = ["offline", "offline:en-wiktionary"];
    const enabled: DictionaryProvider[] = ["offline"];
    await saveDictionaryOrder(order, enabled);
    expect(invoke).toHaveBeenCalledWith("dictionary:saveOrder", { order, enabled });
    const payload = invoke.mock.calls[0]?.[1] as { order: unknown[]; enabled: unknown[] };
    expect(payload.order).not.toBe(order);
    expect(payload.enabled).not.toBe(enabled);
  });
});

describe("normalizeSourceUrl", () => {
  it("rewrites saved KRDict search links to the working English search", () => {
    expect(
      normalizeSourceUrl(
        "https://krdict.korean.go.kr/search/searchResult?nation=eng&query=%EA%B7%B8%EB%A6%AC%EA%B3%A0",
      ),
    ).toBe(
      "https://krdict.korean.go.kr/eng/dicMarinerSearch/search?mainSearchWord=%EA%B7%B8%EB%A6%AC%EA%B3%A0",
    );
    expect(
      normalizeSourceUrl(
        "https://krdict.korean.go.kr/m/eng/searchResult?mainSearchWord=%EA%B7%B8%EB%A6%AC%EA%B3%A0",
      ),
    ).toBe(
      "https://krdict.korean.go.kr/eng/dicMarinerSearch/search?mainSearchWord=%EA%B7%B8%EB%A6%AC%EA%B3%A0",
    );
  });

  it("leaves other URLs unchanged", () => {
    const wiktionary = "https://en.wiktionary.org/wiki/%ED%95%99%EA%B5%90#Korean";
    expect(normalizeSourceUrl(wiktionary)).toBe(wiktionary);
    expect(normalizeSourceUrl("not a url")).toBe("not a url");
  });
});

describe("normalizeDictionarySettings", () => {
  it("derives order and enabled from a legacy single-provider reply", () => {
    const settings = normalizeDictionarySettings({ provider: "wiktionary" });
    expect(settings.order).toEqual(["offline", "offline:en-wiktionary"]);
    expect(settings.enabled).toEqual(["offline", "offline:en-wiktionary"]);
    expect(enabledProviders(settings)).toEqual(["offline", "offline:en-wiktionary"]);
    expect(settings.provider).toBe("offline");
  });

  it("enabledProviders follows priority order, not enabled-list order", () => {
    const settings = normalizeDictionarySettings({
      provider: "offline",
      order: ["offline", "offline:en-wiktionary"],
      enabled: ["offline:en-wiktionary", "offline"],
    });
    expect(enabledProviders(settings)).toEqual(["offline", "offline:en-wiktionary"]);
  });

  it("keeps the core-provided order and enabled lists", () => {
    const settings = normalizeDictionarySettings({
      provider: "offline",
      order: ["offline", "offline:en-wiktionary"],
      enabled: ["offline"],
      builtIn: { version: "2026-11", entries: 54134 },
    });
    expect(settings.order).toEqual(["offline", "offline:en-wiktionary"]);
    expect(enabledProviders(settings)).toEqual(["offline"]);
    expect(settings.builtIn).toEqual({ version: "2026-11", entries: 54134 });
  });
});
