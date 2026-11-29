import { writable } from "svelte/store";
import { embeddedProviders, validCustomEmbed } from "./embedded";

export type EmbedSettings = {
  defaultsVersion?: number;
  enabled: string[];
  /** Every row in display order, including disabled ones. */
  order: string[];
  custom: { id: string; label: string; url: string }[];
};

export const embedSettings = writable<EmbedSettings>({
  defaultsVersion: 1,
  enabled: ["naver-ko", "krdict", "papago"],
  order: ["naver-ko", "krdict", "papago"],
  custom: [],
});

export function loadEmbedSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("sori-embeds") ?? "null");
    if (saved && Array.isArray(saved.enabled)) {
      const enabled = saved.enabled.map((provider: unknown) =>
        provider === "naver" ? "naver-ko" : provider,
      );
      if (saved.defaultsVersion !== 1 && !enabled.includes("papago")) enabled.push("papago");
      const custom: { id: string; label: string; url: string }[] = [];
      for (const item of Array.isArray(saved.custom) ? saved.custom : []) {
        if (
          typeof item?.id === "string" &&
          item.id.startsWith("custom-") &&
          typeof item.url === "string" &&
          validCustomEmbed(item.url) &&
          !custom.some((entry) => entry.id === item.id)
        ) {
          custom.push({
            id: item.id,
            label:
              typeof item.label === "string" && item.label.trim()
                ? item.label.trim()
                : new URL(item.url.replaceAll("{word}", "test")).hostname,
            url: item.url,
          });
        }
      }
      if (typeof saved.customUrl === "string" && validCustomEmbed(saved.customUrl)) {
        custom.push({
          id: "custom-legacy",
          label: new URL(saved.customUrl.replaceAll("{word}", "test")).hostname,
          url: saved.customUrl,
        });
        if (enabled.includes("custom")) enabled.push("custom-legacy");
      }
      const allowed = (id: unknown): id is string =>
        typeof id === "string" &&
        (embeddedProviders.some((entry) => entry.value === id) ||
          custom.some((entry) => entry.id === id));
      const savedOrder: unknown[] = Array.isArray(saved.order)
        ? saved.order.map((id: unknown) =>
            id === "naver" ? "naver-ko" : id === "custom" ? "custom-legacy" : id,
          )
        : [];
      const order = [
        ...new Set([
          ...savedOrder,
          ...enabled,
          ...embeddedProviders.map((entry) => entry.value),
          ...custom.map((entry) => entry.id),
        ]),
      ].filter(allowed);
      const selected = new Set([...new Set(enabled)].filter(allowed));
      embedSettings.set({
        defaultsVersion: 1,
        enabled: order.filter((id) => selected.has(id)),
        order,
        custom,
      });
    }
  } catch {
    // Retain defaults when stored preferences are unavailable.
  }
  return embedSettings.subscribe((settings) => {
    try {
      localStorage.setItem("sori-embeds", JSON.stringify(settings));
    } catch {
      // Storage may be unavailable.
    }
  });
}
