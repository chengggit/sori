import { describe, expect, it } from "vitest";
import { buildCards, clozeContext } from "./cards";
import type { VocabularyEntry } from "../vocabulary/types";

const entry = (overrides: Partial<VocabularyEntry> = {}): VocabularyEntry => ({
  id: 1,
  word: "개발했다고",
  normalizedForm: "개발하다",
  documentId: null,
  sourceTitle: "KAIST",
  context: "새로운 기술을 개발했다고 밝혔다.",
  createdAt: 100,
  definition: {
    term: "개발하다",
    partOfSpeech: "verb",
    hanja: "開發하다",
    text: "develop; exploit",
    sourceUrl: "",
    note: null,
  },
  tags: [],
  ...overrides,
});

describe("review cards", () => {
  it("blanks the saved surface word first, then the normalized form", () => {
    expect(clozeContext(entry())).toBe("새로운 기술을 _____ 밝혔다.");
    const normalizedOnly = entry({ word: "갔어요", normalizedForm: "가다" });
    expect(clozeContext(normalizedOnly)).toBeNull();
    const inContext = entry({
      word: "갔어요",
      normalizedForm: "가다",
      context: "학교에 가다 못 했다.",
    });
    expect(clozeContext(inContext)).toBe("학교에 _____ 못 했다.");
    expect(clozeContext(entry({ context: "아무 말도 없다." }))).toBeNull();
  });

  it("rotates word→meaning, meaning→word and cloze across a session", () => {
    const cards = buildCards([entry(), entry({ id: 2 }), entry({ id: 3 })]);
    expect(cards.map((card) => card.mode)).toEqual(["word-meaning", "meaning-word", "cloze"]);
    expect(cards[0]).toMatchObject({ prompt: "개발하다", promptDetail: "Verb · 開發하다" });
    expect(cards[1].prompt).toBe("develop; exploit");
    expect(cards[2].prompt).toBe("새로운 기술을 _____ 밝혔다.");
  });

  it("meaning-less words only get cloze cards, and unusable words are skipped", () => {
    const clozeOnly = entry({ definition: null });
    expect(buildCards([clozeOnly]).map((card) => card.mode)).toEqual(["cloze"]);
    const unusable = entry({ definition: null, context: "아무 말도 없다." });
    expect(buildCards([unusable])).toEqual([]);
  });
});
