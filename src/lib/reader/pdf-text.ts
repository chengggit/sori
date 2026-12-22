import { tokenizeText } from "../nlp/tokenization";
import { wordHighlightTerms } from "../vocabulary/highlighting";
import { readingPassages, tokenBlocks, type WordRange } from "./tokens";

export type PdfWordRange = WordRange & { terms: string[] };

/** Keep dense PDF pages within the native analysis limit and retain page offsets. */
export async function pdfWordRanges(text: string, isCurrent = () => true): Promise<PdfWordRange[]> {
  const ranges: PdfWordRange[] = [];
  for (const passage of readingPassages(text)) {
    if (!isCurrent()) return [];
    const tokens = await tokenizeText(passage.text);
    if (!isCurrent()) return [];
    for (const block of tokenBlocks(passage.text, tokens)) {
      if (!block.morphemes.length) continue;
      ranges.push({
        start: block.start + passage.start,
        end: block.end + passage.start,
        terms: wordHighlightTerms(block.text, block.morphemes),
      });
    }
  }
  return ranges;
}
