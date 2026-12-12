import type { DictionarySessionCache } from "./session-cache";
import type { Response } from "../../envelope";
import { platform } from "../../platform";

export type DictionaryProvider = "offline" | `offline:${string}`;

export type DictionaryDefinition = {
  term: string;
  partOfSpeech: string;
  text: string;
  sourceUrl: string;
  hanja?: string | null;
  custom?: boolean;
  note?: string | null;
};

export type DictionarySettings = {
  provider: DictionaryProvider;
  order: DictionaryProvider[];
  enabled: DictionaryProvider[];
  builtIn?: { version: string; entries: number } | null;
};

type RawDictionarySettings = {
  provider?: string;
  order?: string[];
  enabled?: string[];
  builtIn?: { version: string; entries: number } | null;
};

const KNOWN_PROVIDERS: DictionaryProvider[] = ["offline", "offline:en-wiktionary"];

function isValidProvider(id: unknown): id is DictionaryProvider {
  return (
    typeof id === "string" &&
    (KNOWN_PROVIDERS.includes(id as DictionaryProvider) || /^offline:[a-z0-9-]+$/.test(id))
  );
}

function dedupedProviders(ids: unknown[]): DictionaryProvider[] {
  return [...new Set(ids.filter(isValidProvider))];
}

/** Accept replies from older cores/mocks that only carry the single provider. */
export function normalizeDictionarySettings(data: RawDictionarySettings): DictionarySettings {
  let order = dedupedProviders(data.order ?? []);
  if (!order.length) {
    order = dedupedProviders([data.provider, ...KNOWN_PROVIDERS]);
  } else {
    for (const known of KNOWN_PROVIDERS) {
      if (!order.includes(known)) order.push(known);
    }
  }
  const storedEnabled = dedupedProviders(data.enabled ?? []).filter((id) => order.includes(id));
  // No stored enablement (older cores/mocks): both bundled packs are
  // enabled by default, with an explicit legacy choice kept alongside.
  const enabled = storedEnabled.length
    ? storedEnabled
    : dedupedProviders([
        ...(isValidProvider(data.provider) ? [data.provider] : []),
        ...KNOWN_PROVIDERS,
      ]).filter((id) => order.includes(id));
  return {
    provider: enabled[0] ?? order[0] ?? "offline",
    order,
    enabled,
    builtIn: data.builtIn ?? null,
  };
}

/** Enabled providers in priority order, for the lookup chain. */
export function enabledProviders(settings: DictionarySettings): DictionaryProvider[] {
  const enabled = new Set(settings.enabled ?? []);
  const ordered = (settings.order ?? []).filter((id) => enabled.has(id));
  return dedupedProviders(ordered.length ? ordered : (settings.enabled ?? []));
}

/**
 * Repair source URLs saved before the KRDict site restructure: the old
 * desktop /search/searchResult path (and the interim mobile-search links)
 * 404, so rewrite them to the working English dicMarinerSearch entry
 * point. Other URLs pass through unchanged.
 */
export function normalizeSourceUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname === "krdict.korean.go.kr" &&
      (parsed.pathname.startsWith("/search/searchResult") ||
        parsed.pathname.startsWith("/m/eng/searchResult"))
    ) {
      const query = parsed.searchParams.get("query") ?? parsed.searchParams.get("mainSearchWord");
      if (query) {
        return `https://krdict.korean.go.kr/eng/dicMarinerSearch/search?mainSearchWord=${encodeURIComponent(query)}`;
      }
    }
  } catch {
    // Not a URL — return as-is.
  }
  return url;
}

function lookupWord(term: string, provider: DictionaryProvider) {
  return platform.invoke<DictionaryDefinition[]>("dictionary:lookup", { term, provider });
}

/** POS filtering prevents an ending/particle from using an unrelated homonym. */
export function matchesPartOfSpeech(definition: DictionaryDefinition, tag?: string) {
  if (!tag) return true;
  const pos = definition.partOfSpeech.toLowerCase();
  if (tag.startsWith("E")) return /ending|suffix|어미/.test(pos);
  if (tag.startsWith("J")) return /particle|조사/.test(pos);
  if (tag.split("-")[0] === "VX") return /auxiliary|보조/.test(pos);
  if (/^XS/.test(tag)) return /suffix|접사/.test(pos);
  if (tag === "XPN") return /prefix|접사/.test(pos);
  return true;
}

/**
 * Try each provider in order until one returns definitions that survive
 * POS filtering. The total budget bounds how long a chain of slow online
 * providers can stall a lookup.
 */
export async function lookupWithFallback(
  term: string,
  providers: readonly DictionaryProvider[],
  tag?: string,
  cache?: DictionarySessionCache,
  budgetMs = 10_000,
): Promise<Response<DictionaryDefinition[]>> {
  const deadline = Date.now() + budgetMs;
  let last: Response<DictionaryDefinition[]> | undefined;
  for (const provider of providers) {
    if (last && Date.now() >= deadline) break;
    const reply = cache
      ? await cache.load(term, provider, tag, () => fetchFromProvider(term, provider, tag))
      : await fetchFromProvider(term, provider, tag);
    last = reply;
    if (reply.ok && reply.data?.length) return reply;
  }
  return last ?? { ok: true, data: [], error: "" };
}

async function fetchFromProvider(term: string, provider: DictionaryProvider, tag?: string) {
  // Prefinal endings can be indexed with both boundary hyphens, e.g. -겠-.
  const terms = tag?.split("-")[0] === "EP" && !term.endsWith("-") ? [term, `${term}-`] : [term];
  let reply = await lookupWord(terms[0], provider);
  for (let index = 0; ; index++) {
    const filtered = {
      ...reply,
      data: reply.data?.filter((definition) => matchesPartOfSpeech(definition, tag)) ?? null,
    };
    if (!filtered.ok || filtered.data?.length || index + 1 >= terms.length) return filtered;
    reply = await lookupWord(terms[index + 1], provider);
  }
}

export async function dictionarySettings(): Promise<Response<DictionarySettings>> {
  const reply = await platform.invoke<RawDictionarySettings>("dictionary:settings");
  if (!reply.ok || !reply.data) return reply as Response<DictionarySettings>;
  return { ...reply, data: normalizeDictionarySettings(reply.data) };
}

export type InstalledPack = {
  id: string;
  version: string | null;
  entries: number | null;
  source: string | null;
  license: string | null;
  bundled: boolean;
};

export type DictionaryDownload = { packId: string; bytes: number };

export async function dictionaryPacks() {
  const reply = await platform.invoke<InstalledPack[]>("dictionary:packs");
  return reply.ok && Array.isArray(reply.data) ? reply : { ...reply, data: [] };
}

export function downloadDictionaryPack(pack: { id: string; url: string; sha256: string }) {
  return platform.invoke<DictionaryDownload>("dictionaries:download", {
    packId: pack.id,
    url: pack.url,
    sha256: pack.sha256,
  });
}

export function cancelDictionaryDownload(packId: string) {
  return platform.invoke<null>("dictionaries:cancelDownload", { packId });
}

export function removeDictionaryPack(packId: string) {
  return platform.invoke<null>("dictionaries:remove", { packId });
}

export function saveDictionaryOrder(order: DictionaryProvider[], enabled: DictionaryProvider[]) {
  // Copy explicitly: callers pass reactive state proxies, which Electron's
  // IPC structured clone rejects ("An object could not be cloned").
  return platform.invoke<null>("dictionary:saveOrder", {
    order: [...order],
    enabled: [...enabled],
  });
}

export function openExternal(url: string) {
  return platform.invoke<null>("shell:openExternal", { url });
}
