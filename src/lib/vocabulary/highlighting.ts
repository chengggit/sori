import { wholeWordTerms } from "../reader/breakdown";
import type { KoreanToken } from "../nlp/tokenization";
import { normalizeDisplayText } from "../text";
import type { VocabularyLexiconEntry } from "./types";

export type HighlightTier = "learning" | "known";
export type HighlightIndex = Map<string, HighlightTier>;

function normalizeTerm(value: string) {
  return normalizeDisplayText(value.trim());
}

/** Map saved word forms and normalized forms to their strongest known state. */
export function buildHighlightIndex(
  entries: VocabularyLexiconEntry[] | null | undefined,
): HighlightIndex {
  const index: HighlightIndex = new Map();
  for (const entry of entries ?? []) {
    for (const term of [entry.word, entry.normalizedForm]) {
      const normalized = normalizeTerm(term?.trim() ?? "");
      if (!normalized) continue;
      if (entry.status === "known" || !index.has(normalized)) {
        index.set(normalized, entry.status);
      }
    }
  }
  return index;
}

/** Find the highlight tier for a clickable Korean word block. */
export function highlightTier(
  text: string,
  morphemes: KoreanToken[],
  index: HighlightIndex,
): HighlightTier | null {
  if (!index.size || !morphemes.length) return null;
  let tier: HighlightTier | null = null;
  for (const term of wholeWordTerms(text, morphemes)) {
    const matched = index.get(normalizeTerm(term));
    if (matched === "known") return "known";
    if (matched === "learning") tier = "learning";
  }
  return tier;
}
