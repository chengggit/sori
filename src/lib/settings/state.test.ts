import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  dictionarySettings: vi.fn(),
  saveDictionaryOrder: vi.fn(),
  saveDictionaryKey: vi.fn(),
  removeDictionaryKey: vi.fn(),
}));
vi.mock("$lib/dictionary/lookup", () => mocks);

import { SettingsModel } from "./state.svelte";

const settingsData = {
  provider: "offline" as const,
  order: ["offline", "wiktionary", "krdict"] as Array<"offline" | "wiktionary" | "krdict">,
  enabled: ["offline", "wiktionary"] as Array<"offline" | "wiktionary">,
  hasKey: false,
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
    await model.saveOrder(["wiktionary", "offline", "krdict"], ["wiktionary", "offline"]);
    expect(model.dictionary.busy).toBe(false);
    expect(model.dictionary.error).toContain("could not be cloned");

    // The next save goes through and clears the busy flag again.
    await model.saveOrder(["offline", "wiktionary", "krdict"], ["offline", "wiktionary"]);
    expect(model.dictionary.busy).toBe(false);
    expect(model.dictionary.error).toBe("");
    expect(mocks.saveDictionaryOrder).toHaveBeenCalledTimes(2);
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
