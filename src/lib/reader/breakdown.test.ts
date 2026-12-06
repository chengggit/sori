import { describe, expect, it } from "vitest";
import type { KoreanToken } from "../nlp/tokenization";
import { wholeWordTerms, wordBreakdown } from "./breakdown";

function token(form: string, tag: string): KoreanToken {
  return { form, tag, surface: form, start: 0, end: form.length, wordIndex: 0, sentenceIndex: 0 };
}

describe("breakdown", () => {
  it("forms dictionary lookup terms for every part of 쉬어보면", () => {
    const parts = wordBreakdown([
      token("쉬", "VV"),
      token("어", "EC"),
      token("보", "VX"),
      token("면", "EC"),
    ]);
    expect(parts.map((part) => part.term)).toEqual(["쉬다", "-어", "보다", "-면"]);
  });
  it("forms dictionary entries for particles and verbs", () => {
    const term = (form: string, tag: string) => wordBreakdown([token(form, tag)])[0].term;
    expect(term("은", "JX")).toBe("-은");
    expect(term("가다", "VV")).toBe("가다");
    expect(term("학교", "NNG")).toBe("학교");
    expect(wholeWordTerms("가다", [token("가다", "VV")])).toEqual(["가다"]);
  });

  it("derives lookup terms up to the first particle", () => {
    const terms = wholeWordTerms("공부했어요", [
      token("공부", "NNG"),
      token("하", "XSV"),
      token("았", "EP"),
    ]);
    expect(terms).toContain("공부했어요");
    expect(terms).toContain("공부하다");
  });

  it("merges 하 into a preceding noun and keeps endings separate", () => {
    const parts = wordBreakdown([token("공부", "NNG"), token("하", "XSV"), token("았", "EP")]);
    expect(parts[0]).toMatchObject({ form: "공부하", term: "공부하다", tag: "VV" });
    expect(parts[1]).toMatchObject({ term: "-았", tag: "EP" });
  });
});
