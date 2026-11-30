import { describe, it, expect } from "vitest";
import { matchesPartOfSpeech, type DictionaryDefinition } from "./lookup";
const definition = (partOfSpeech: string): DictionaryDefinition => ({
  term: "-면",
  text: "meaning",
  sourceUrl: "",
  partOfSpeech,
});
describe("dictionary meanings for Kiwi parts", () => {
  it("keeps endings and particles distinct from same-spelled nouns", () => {
    expect(matchesPartOfSpeech(definition("suffix"), "EC")).toBe(true);
    expect(matchesPartOfSpeech(definition("어미"), "EF")).toBe(true);
    expect(matchesPartOfSpeech(definition("noun"), "EC")).toBe(false);
    expect(matchesPartOfSpeech(definition("조사"), "JX")).toBe(true);
    expect(matchesPartOfSpeech(definition("noun"), "JX")).toBe(false);
  });
  it("uses auxiliary rather than ordinary verb meanings for VX", () => {
    expect(matchesPartOfSpeech(definition("보조 동사"), "VX")).toBe(true);
    expect(matchesPartOfSpeech(definition("auxiliary verb"), "VX")).toBe(true);
    expect(matchesPartOfSpeech(definition("verb"), "VX")).toBe(false);
  });
});
