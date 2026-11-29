import type { DictionarySessionCache } from "./session-cache";
import { platform } from "../../platform";

export type DictionaryProvider = "wiktionary" | "krdict";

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
  hasKey: boolean;
  key: string | null;
};

export function lookupWord(term: string, provider: DictionaryProvider) {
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

export function lookupWithFallback(
  term: string,
  provider: DictionaryProvider,
  tag?: string,
  cache?: DictionarySessionCache,
) {
  return cache
    ? cache.load(term, provider, tag, () => fetchWithFallback(term, provider, tag))
    : fetchWithFallback(term, provider, tag);
}
async function fetchWithFallback(term: string, provider: DictionaryProvider, tag?: string) {
  // Prefinal endings can be indexed with both boundary hyphens, e.g. -겠-.
  const terms = tag?.split("-")[0] === "EP" && !term.endsWith("-") ? [term, `${term}-`] : [term];
  async function from(source: DictionaryProvider) {
    let reply = await lookupWord(terms[0], source);
    for (let index = 0; ; index++) {
      const filtered = {
        ...reply,
        data: reply.data?.filter((definition) => matchesPartOfSpeech(definition, tag)) ?? null,
      };
      if (!filtered.ok || filtered.data?.length || index + 1 >= terms.length) return filtered;
      reply = await lookupWord(terms[index + 1], source);
    }
  }
  const reply = await from(provider);
  return provider === "krdict" && (!reply.ok || !reply.data?.length) ? from("wiktionary") : reply;
}

export function dictionarySettings() {
  return platform.invoke<DictionarySettings>("dictionary:settings");
}

export function saveDictionaryKey(key: string) {
  return platform.invoke<null>("dictionary:saveKey", { key });
}

export function selectDictionary(provider: DictionaryProvider) {
  return platform.invoke<null>("dictionary:select", { provider });
}

export function removeDictionaryKey() {
  return platform.invoke<null>("dictionary:removeKey");
}

export function openExternal(url: string) {
  return platform.invoke<null>("shell:openExternal", { url });
}
