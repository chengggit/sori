/** Compose decomposed Hangul for display without rewriting imported filenames or data. */
export function normalizeDisplayText(text: string): string {
  return text.normalize("NFC");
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
