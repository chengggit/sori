import type { KoreanToken } from "../nlp/tokenization";

function dictionaryForm(token: KoreanToken) {
  const tag = token.tag.split("-")[0];
  if (/^[JE]/.test(tag) || ["XSN", "XSV", "XSA"].includes(tag)) return `-${token.form}`;
  if (!["VV", "VA", "VX", "VCP", "VCN"].includes(tag)) return token.form;
  return token.form.endsWith("다") ? token.form : `${token.form}다`;
}

export function wholeWordTerms(word: string, tokens: KoreanToken[]) {
  // Prefixes, nouns and derivational suffixes stay together; inflection and
  // attached particles mark the end of the lexical form.
  const boundary = tokens.findIndex((token) => /^[JE]/.test(token.tag));
  const lexical = boundary < 0 ? tokens : tokens.slice(0, boundary);
  let lemma = lexical.map((token) => token.form).join("");
  const lastTag = lexical.at(-1)?.tag.split("-")[0] ?? "";
  if (["VV", "VA", "VX", "VCP", "VCN", "XSV", "XSA"].includes(lastTag) && !lemma.endsWith("다"))
    lemma += "다";
  const derivation = lexical.findIndex(
    (token) => ["XSV", "XSA"].includes(token.tag.split("-")[0]) && token.form === "되",
  );
  const base =
    derivation >= 0
      ? lexical
          .slice(0, derivation)
          .map((token) => token.form)
          .join("")
      : "";
  return [...new Set([word.trim(), lemma, base].filter((term) => term && [...term].length <= 100))];
}

export type WordPart = {
  form: string;
  tag: string;
  term: string;
};

export function wordBreakdown(tokens: KoreanToken[]): WordPart[] {
  const parts: WordPart[] = [];
  for (const token of tokens) {
    const tag = token.tag.split("-")[0];
    const previous = parts.at(-1);
    if (
      ["XSV", "XSA"].includes(tag) &&
      token.form === "하" &&
      previous &&
      /^(NNG|NNP|XR)$/.test(previous.tag)
    ) {
      previous.form += token.form;
      previous.term = `${previous.form}다`;
      previous.tag = tag === "XSV" ? "VV" : "VA";
    } else {
      parts.push({
        form: token.form,
        tag: token.tag,
        term: dictionaryForm(token),
      });
    }
  }
  return parts;
}
