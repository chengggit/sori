import { describe, expect, it } from "vitest";
import {
  VOCABULARY_EXPORT_FORMAT,
  VOCABULARY_EXPORT_VERSION,
  vocabularyCsv,
  vocabularyExport,
  vocabularyJson,
  type ExportedVocabularyWord,
} from "./export";
import type { VocabularyEntry } from "./types";

const entry = (overrides: Partial<VocabularyEntry> = {}): VocabularyEntry => ({
  id: 1,
  word: "개발했다고",
  normalizedForm: "개발하다",
  documentId: null,
  sourceTitle: "KAIST",
  context: "새로운 기술을 개발했다고 밝혔다.",
  createdAt: 1795800000,
  definition: {
    term: "개발하다",
    partOfSpeech: "verb",
    hanja: "開發하다",
    text: "develop; exploit",
    sourceUrl: "https://krdict.korean.go.kr/eng",
    note: "Science vocabulary",
  },
  tags: ["reading", "science"],
  ...overrides,
});

describe("vocabulary export", () => {
  it("writes versioned JSON with normalized fields and saved dates", () => {
    const exportedAt = new Date("2026-12-15T01:02:03.000Z");
    const parsed = JSON.parse(
      vocabularyJson(
        [
          entry(),
          entry({
            id: 2,
            word: "학교".normalize("NFD"),
            normalizedForm: " ",
            definition: null,
            tags: [],
            sourceTitle: "",
            context: "",
          }),
        ],
        exportedAt,
      ),
    ) as {
      format: string;
      version: number;
      exportedAt: string;
      words: ExportedVocabularyWord[];
    };
    expect(parsed).toEqual({
      format: VOCABULARY_EXPORT_FORMAT,
      version: VOCABULARY_EXPORT_VERSION,
      exportedAt: "2026-12-15T01:02:03.000Z",
      words: [
        {
          word: "개발했다고",
          normalizedForm: "개발하다",
          meaning: "develop; exploit",
          partOfSpeech: "verb",
          hanja: "開發하다",
          context: "새로운 기술을 개발했다고 밝혔다.",
          sourceTitle: "KAIST",
          tags: ["reading", "science"],
          note: "Science vocabulary",
          savedAt: new Date(1795800000 * 1000).toISOString(),
        },
        {
          word: "학교",
          normalizedForm: null,
          meaning: null,
          partOfSpeech: null,
          hanja: null,
          context: "",
          sourceTitle: "",
          tags: [],
          note: null,
          savedAt: new Date(1795800000 * 1000).toISOString(),
        },
      ],
    });
    expect(vocabularyJson([entry()], exportedAt).endsWith("}\n")).toBe(true);
  });

  it("writes UTF-8 BOM CSV with RFC 4180 quoting and flat columns", () => {
    const csv = vocabularyCsv([
      entry({
        context: '그는 "좋다", 나는 참았다\n다음 줄',
        definition: {
          term: "개발하다",
          partOfSpeech: "Unknown",
          hanja: "",
          text: "develop, exploit",
          sourceUrl: "",
          note: "line one\nline two",
        },
        tags: ["reading", "with, comma"],
      }),
    ]);
    expect(csv.startsWith("\ufeff")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.slice(1)).toBe(
      [
        "Word,Normalized form,Meaning,Part of speech,Hanja,Context,Source title,Tags,Note,Saved at",
        `개발했다고,개발하다,"develop, exploit",,,"그는 ""좋다"", 나는 참았다\n다음 줄",KAIST,"reading; with, comma","line one\nline two",${new Date(1795800000 * 1000).toISOString()}`,
      ].join("\r\n") + "\r\n",
    );
  });

  it("dispatches by format", () => {
    const now = new Date("2026-12-15T00:00:00.000Z");
    expect(vocabularyExport([entry()], "json", now)).toBe(vocabularyJson([entry()], now));
    expect(vocabularyExport([entry()], "csv", now)).toBe(vocabularyCsv([entry()]));
  });
});
