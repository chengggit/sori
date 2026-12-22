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
  if (!Array.isArray(entries)) return index;
  for (const entry of entries) {
    if (
      !entry ||
      (entry.status !== "learning" && entry.status !== "known") ||
      typeof entry.word !== "string"
    ) {
      continue;
    }
    for (const term of [
      entry.word,
      typeof entry.normalizedForm === "string" ? entry.normalizedForm : null,
    ]) {
      if (typeof term !== "string") continue;
      const normalized = normalizeTerm(term);
      if (!normalized) continue;
      if (entry.status === "known" || !index.has(normalized)) {
        index.set(normalized, entry.status);
      }
    }
  }
  return index;
}

/** Normalized lookup terms for a clickable Korean word block. */
export function wordHighlightTerms(text: string, morphemes: KoreanToken[]) {
  if (!morphemes.length) return [];
  return wholeWordTerms(text, morphemes).map(normalizeTerm);
}

/** Match normalized word terms against the saved-word index. */
export function termsHighlightTier(terms: string[], index: HighlightIndex): HighlightTier | null {
  if (!index.size) return null;
  let tier: HighlightTier | null = null;
  for (const term of terms) {
    const matched = index.get(term);
    if (matched === "known") return "known";
    if (matched === "learning") tier = "learning";
  }
  return tier;
}

/** Find the highlight tier for a clickable Korean word block. */
export function highlightTier(
  text: string,
  morphemes: KoreanToken[],
  index: HighlightIndex,
): HighlightTier | null {
  return termsHighlightTier(wordHighlightTerms(text, morphemes), index);
}
