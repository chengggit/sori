import { writable } from "svelte/store";
import { embeddedProviders, validCustomEmbed } from "./embedded";

export type EmbedSettings = {
  defaultsVersion?: number;
  enabled: string[];
  /** Every row in display order, including disabled ones. */
  order: string[];
  custom: { id: string; label: string; url: string }[];
};

type StoredEmbedSettings = {
  enabled: unknown[];
  order: unknown[];
  custom: unknown[];
  defaultsVersion?: unknown;
  customUrl?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

/** Stored preferences are untrusted: keep only the fields with a usable shape. */
function readStoredSettings(value: unknown): StoredEmbedSettings | null {
  if (!isRecord(value) || !isUnknownArray(value.enabled)) return null;
  return {
    enabled: value.enabled,
    order: isUnknownArray(value.order) ? value.order : [],
    custom: isUnknownArray(value.custom) ? value.custom : [],
    defaultsVersion: value.defaultsVersion,
    customUrl: value.customUrl,
  };
}

function embedHostname(template: string) {
  return new URL(template.replaceAll("{word}", "test")).hostname;
}

export const embedSettings = writable<EmbedSettings>({
  defaultsVersion: 1,
  enabled: ["naver-ko", "krdict", "papago"],
  order: ["naver-ko", "krdict", "papago"],
  custom: [],
});

export function loadEmbedSettings() {
  try {
    const saved = readStoredSettings(JSON.parse(localStorage.getItem("sori-embeds") ?? "null"));
    if (saved) {
      const enabled = saved.enabled.map((provider) => (provider === "naver" ? "naver-ko" : provider));
      if (saved.defaultsVersion !== 1 && !enabled.includes("papago")) enabled.push("papago");
      const custom: EmbedSettings["custom"] = [];
      for (const item of saved.custom) {
        if (!isRecord(item)) continue;
        const { id, label, url } = item;
        if (
          typeof id === "string" &&
          id.startsWith("custom-") &&
          typeof url === "string" &&
          validCustomEmbed(url) &&
          !custom.some((entry) => entry.id === id)
        ) {
          custom.push({
            id,
            label: typeof label === "string" && label.trim() ? label.trim() : embedHostname(url),
            url,
          });
        }
      }
      if (typeof saved.customUrl === "string" && validCustomEmbed(saved.customUrl)) {
        custom.push({
          id: "custom-legacy",
          label: embedHostname(saved.customUrl),
          url: saved.customUrl,
        });
        if (enabled.includes("custom")) enabled.push("custom-legacy");
      }
      const allowed = (id: unknown): id is string =>
        typeof id === "string" &&
        (embeddedProviders.some((entry) => entry.value === id) ||
          custom.some((entry) => entry.id === id));
      const savedOrder = saved.order.map((id: unknown) =>
        id === "naver" ? "naver-ko" : id === "custom" ? "custom-legacy" : id,
      );
      const order = [
        ...new Set([
          ...savedOrder,
          ...enabled,
          ...embeddedProviders.map((entry) => entry.value),
          ...custom.map((entry) => entry.id),
        ]),
      ].filter(allowed);
      const selected = new Set(enabled.filter(allowed));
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
