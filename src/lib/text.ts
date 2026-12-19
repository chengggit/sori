/** Compose decomposed Hangul for display without rewriting imported filenames or data. */
export function normalizeDisplayText(text: string): string {
  return text.normalize("NFC");
}

const SENTENCE_END = /[.!?。？！]/u;
const SENTENCE_CLOSER = /["'”’」』】)\]]/u;
const SPACE = /\s/u;

function sentenceBoundary(text: string, index: number) {
  if (!SENTENCE_END.test(text[index])) return false;
  const next = text[index + 1];
  if (next === undefined || SPACE.test(next)) return true;
  let cursor = index + 1;
  while (cursor < text.length && SENTENCE_CLOSER.test(text[cursor])) cursor++;
  return cursor === text.length || SPACE.test(text[cursor]);
}

function blankLineAt(text: string, index: number) {
  if (text[index] !== "\n") return false;
  return text[index + 1] === "\n" || (text[index + 1] === "\r" && text[index + 2] === "\n");
}

/**
 * Return the sentence surrounding the UTF-16 range [start, end) without
 * crossing sentence punctuation or blank-line paragraph breaks. Soft line
 * wraps inside a sentence are collapsed to spaces.
 */
export function sentenceContext(text: string, start: number, end: number): string {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  let sentenceStart = 0;
  for (let index = from - 1; index >= 0; index--) {
    if (sentenceBoundary(text, index) || blankLineAt(text, index)) {
      sentenceStart = index + 1;
      break;
    }
  }
  while (
    sentenceStart < from &&
    (SPACE.test(text[sentenceStart]) || SENTENCE_CLOSER.test(text[sentenceStart]))
  ) {
    sentenceStart++;
  }
  let sentenceEnd = text.length;
  for (let index = to; index < text.length; index++) {
    if (sentenceBoundary(text, index)) {
      sentenceEnd = index + 1;
      while (sentenceEnd < text.length && SENTENCE_CLOSER.test(text[sentenceEnd])) {
        sentenceEnd++;
      }
      break;
    }
    if (blankLineAt(text, index)) {
      sentenceEnd = index;
      break;
    }
  }
  return text.slice(sentenceStart, sentenceEnd).replace(/\s+/gu, " ").trim();
}

const VIDEO_TAG =
  "x26[45]|h\\.?26[45]|hevc|avc|web[- ]?dl|webrip|bluray|brrip|bdrip|hdrip|dvdrip|remux|1080p|720p|2160p|480p";

// JavaScript has no Unicode-aware `\b`, so a negative lookahead keeps the
// release tag from ending inside a non-ASCII word just as the Rust regex did.
const WORD_CHARACTER = "[\\p{Alphabetic}\\p{M}\\p{N}\\p{Pc}]";

const RELEASE_SUFFIX = new RegExp(
  `[\\s._-]+(?:nf[\\s._-]+)?\\[?(?:${VIDEO_TAG})(?!${WORD_CHARACTER})` +
    `(?:[\\s._-]*(?:\\[[^\\]]*\\]|\\]|${VIDEO_TAG}|aac(?:[25]\\.[01])?|ddp?(?:[25]\\.[01])?|e?ac3|nf|proper|repack))*` +
    `[\\s._-]*$`,
  "iu",
);

/** Tidy a local video filename for display without rewriting the stored title. */
export function displayTitle(title: string): string {
  const suffix = RELEASE_SUFFIX.exec(title);
  if (!suffix) return title.trim();
  const cleaned = title
    .slice(0, suffix.index)
    .replace(/[._]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
    .replace(/^[-_\s]+|[-_\s]+$/g, "");
  return cleaned || title.trim();
}
