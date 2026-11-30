import { tokenizeText } from "../nlp/tokenization";
import { readingPassages, wordRanges, type WordRange } from "./tokens";

/** Keep dense PDF pages within the native analysis limit and retain page offsets. */
export async function pdfWordRanges(text: string, isCurrent = () => true): Promise<WordRange[]> {
  const ranges: WordRange[] = [];
  for (const passage of readingPassages(text)) {
    if (!isCurrent()) return [];
    const tokens = await tokenizeText(passage.text);
    if (!isCurrent()) return [];
    ranges.push(
      ...wordRanges(passage.text, tokens).map(({ start, end }) => ({
        start: start + passage.start,
        end: end + passage.start,
      })),
    );
  }
  return ranges;
}
