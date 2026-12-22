import { describe, expect, it } from "vitest";
import type { KoreanToken } from "../nlp/tokenization";
import { buildHighlightIndex, highlightTier } from "./highlighting";
import type { VocabularyLexiconEntry } from "./types";

function token(form: string, tag: string): KoreanToken {
  return { form, tag, surface: form, start: 0, end: form.length, wordIndex: 0, sentenceIndex: 0 };
}

function entry(
  word: string,
  status: "learning" | "known" = "learning",
  normalizedForm: string | null = null,
): VocabularyLexiconEntry {
  return { word, normalizedForm, status };
}

describe("word highlighting", () => {
  it("matches saved words, attached particles, and dictionary forms", () => {
    const index = buildHighlightIndex([entry("학교", "learning"), entry("먹었어요", "known", "먹다")]);
    const schoolTokens = [token("학교", "NNG"), token("에", "JKB")];
    expect(highlightTier("학교에", schoolTokens, index)).toBe("learning");
    const eatTokens = [token("먹", "VV"), token("고", "EC")];
    expect(highlightTier("먹고", eatTokens, index)).toBe("known");
    expect(highlightTier("먹고", eatTokens, buildHighlightIndex([]))).toBeNull();
    expect(highlightTier("먹고", [], index)).toBeNull();
  });

  it("matches saved surface forms and normalized display forms", () => {
    const index = buildHighlightIndex([
      entry("먹었어요", "learning", "먹다"),
      entry("학교".normalize("NFD"), "known"),
    ]);
    const surface = [token("먹", "VV"), token("었", "EP"), token("어요", "EF")];
    expect(highlightTier("먹었어요", surface, index)).toBe("learning");
    expect(highlightTier("학교", [token("학교", "NNG")], index)).toBe("known");
  });

  it("prefers the known tier when several entries share a form", () => {
    const index = buildHighlightIndex([entry("학교", "learning", "학교"), entry("학교", "known")]);
    expect(highlightTier("학교", [token("학교", "NNG")], index)).toBe("known");
  });

  it("does not match substrings or multi-word phrases", () => {
    const index = buildHighlightIndex([entry("학"), entry("학교 에")]);
    expect(highlightTier("학교", [token("학교", "NNG")], index)).toBeNull();
    expect(highlightTier("학교", [token("학교", "NNG")], buildHighlightIndex(null))).toBeNull();
    expect(
      buildHighlightIndex({ word: "학교", status: "known" } as unknown as VocabularyLexiconEntry[]),
    ).toEqual(new Map());
  });
});
