import { afterEach, expect, it, vi } from "vitest";
import { get } from "svelte/store";
import { embedSettings, loadEmbedSettings } from "./embed-settings";
afterEach(() => vi.unstubAllGlobals());
it("restores saved row positions, including disabled tabs, and filters invalid providers", () => {
  let stored = JSON.stringify({
    enabled: ["papago", "naver", "krdict", "custom-one", "custom-bad", "unknown"],
    order: ["custom-two", "papago", "naver", "krdict", "custom-one", "unknown"],
    custom: [
      { id: "custom-one", url: "https://example.com/{word}" },
      { id: "custom-two", label: "My dictionary", url: "https://two.example/{word}" },
      { id: "custom-bad", label: "Bad", url: "http://example.com/{word}" },
    ],
  });
  vi.stubGlobal("localStorage", {
    getItem: () => stored,
    setItem: (_key: string, value: string) => {
      stored = value;
    },
  });
  const stop = loadEmbedSettings();
  expect(get(embedSettings).order).toEqual([
    "custom-two",
    "papago",
    "naver-ko",
    "krdict",
    "custom-one",
  ]);
  expect(get(embedSettings).enabled).toEqual(["papago", "naver-ko", "krdict", "custom-one"]);
  expect(get(embedSettings).custom).toEqual([
    { id: "custom-one", label: "example.com", url: "https://example.com/{word}" },
    { id: "custom-two", label: "My dictionary", url: "https://two.example/{word}" },
  ]);
  stop();
});
