import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  dictionarySettings: vi.fn(),
  saveDictionaryOrder: vi.fn(),
}));
vi.mock("$lib/dictionary/lookup", () => mocks);

import { SettingsModel } from "./state.svelte";

const settingsData = {
  provider: "offline" as const,
  order: ["offline", "offline:en-wiktionary"] as Array<"offline" | "offline:en-wiktionary">,
  enabled: ["offline"] as Array<"offline" | "offline:en-wiktionary">,
  builtIn: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.dictionarySettings.mockResolvedValue({ ok: true, data: settingsData, error: "" });
  mocks.saveDictionaryOrder.mockResolvedValue({ ok: true, data: null, error: "" });
});

describe("SettingsModel dictionary mutations", () => {
  it("does not wedge busy when the save command throws", async () => {
    const model = new SettingsModel();
    await model.loadDictionary();
    expect(model.dictionary.ready).toBe(true);

    // The Electron structured-clone failure that wedged the priority list:
    // platform.invoke rejects instead of returning a failed response.
    mocks.saveDictionaryOrder.mockRejectedValueOnce(new Error("An object could not be cloned."));
    await model.saveOrder(["offline:en-wiktionary", "offline"], ["offline:en-wiktionary", "offline"]);
    expect(model.dictionary.busy).toBe(false);
    expect(model.dictionary.error).toContain("could not be cloned");
    // The failure resyncs from the server exactly once.
    expect(mocks.dictionarySettings).toHaveBeenCalledTimes(2);

    // The next save succeeds quietly: no reload on success.
    await model.saveOrder(["offline", "offline:en-wiktionary"], ["offline", "offline:en-wiktionary"]);
    expect(model.dictionary.busy).toBe(false);
    expect(model.dictionary.error).toBe("");
    expect(mocks.saveDictionaryOrder).toHaveBeenCalledTimes(2);
    expect(mocks.dictionarySettings).toHaveBeenCalledTimes(2);
    model.dispose();
  });

  it("successful saves never toggle busy, loading, or reload settings", async () => {
    const model = new SettingsModel();
    await model.loadDictionary();
    let resolveSave!: (value: { ok: boolean; data: null; error: string }) => void;
    mocks.saveDictionaryOrder.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    const pending = model.saveOrder(["offline", "offline:en-wiktionary"], ["offline"]);
    await vi.waitFor(() => expect(resolveSave).toBeTypeOf("function"));
    // While the write is in flight nothing flickers: busy stays false, so
    // the dialog close button and the priority list stay put.
    expect(model.dictionary.busy).toBe(false);
    expect(model.dictionary.loading).toBe(false);
    resolveSave({ ok: true, data: null, error: "" });
    await pending;
    expect(model.dictionary.busy).toBe(false);
    expect(mocks.dictionarySettings).toHaveBeenCalledTimes(1);
    model.dispose();
  });

  it("does not wedge loading when reloading settings throws", async () => {
    const model = new SettingsModel();
    mocks.dictionarySettings.mockRejectedValueOnce(new Error("bridge unavailable"));
    await model.loadDictionary();
    expect(model.dictionary.loading).toBe(false);
    expect(model.dictionary.error).toContain("bridge unavailable");
    expect(model.dictionary.ready).toBe(false);

    await model.loadDictionary();
    expect(model.dictionary.loading).toBe(false);
    expect(model.dictionary.ready).toBe(true);
    model.dispose();
  });
});
