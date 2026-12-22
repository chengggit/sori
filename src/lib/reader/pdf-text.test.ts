import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../nlp/tokenization", () => ({ tokenizeText: vi.fn() }));
import { tokenizeText } from "../nlp/tokenization";
import { pdfWordRanges } from "./pdf-text";
const analyze = vi.mocked(tokenizeText);
beforeEach(() => {
  analyze.mockReset();
});

it("chunks dense Unicode pages within the native limit and restores page-wide UTF-16 offsets", async () => {
  const text = "😀 학교 ".repeat(4000);
  analyze.mockImplementation((passage) =>
    Promise.resolve(
      [...passage.matchAll(/학교/g)].map((match, wordIndex) => ({
        form: "학교",
        surface: "학교",
        tag: "NNG",
        start: match.index,
        end: match.index + 2,
        wordIndex,
        sentenceIndex: 0,
      })),
    ),
  );
  const ranges = await pdfWordRanges(text);
  expect(ranges).toEqual(
    [...text.matchAll(/학교/g)].map((match) => ({
      start: match.index,
      end: match.index + 2,
      terms: ["학교"],
    })),
  );
  expect(analyze.mock.calls.length).toBeGreaterThan(1);
  for (const [passage] of analyze.mock.calls) {
    expect(new TextEncoder().encode(passage).length).toBeLessThanOrEqual(16384);
    expect(passage).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/u);
  }
});

it("stops scheduling chunks and discards results for an evicted page", async () => {
  let finish!: (tokens: []) => void;
  analyze.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  let current = true;
  const result = pdfWordRanges("학교 ".repeat(4000), () => current);
  current = false;
  finish([]);
  expect(await result).toEqual([]);
  expect(analyze).toHaveBeenCalledOnce();
});
