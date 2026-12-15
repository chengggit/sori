import { normalizeDisplayText } from "../text";
import { capitalize, displayWord, formatMeaning, partOfSpeech } from "../vocabulary/entries";
import type { VocabularyEntry } from "../vocabulary/types";

type ReviewMode = "word-meaning" | "meaning-word" | "cloze";

export type ReviewCard = {
  entry: VocabularyEntry;
  mode: ReviewMode;
  /** Front of the card: the word, the meaning, or the cloze sentence. */
  prompt: string;
  /** Part of speech and hanja hint shown under the prompt, when known. */
  promptDetail: string;
  meaning: string | null;
  word: string;
};

const BLANK = "_____";

/**
 * The saved context with the saved word blanked out, or null when neither
 * the saved surface form nor its normalized form appears in the sentence.
 */
export function clozeContext(entry: VocabularyEntry): string | null {
  const context = normalizeDisplayText(entry.context);
  const targets = [...new Set([entry.word, displayWord(entry), entry.normalizedForm ?? ""])]
    .map((target) => normalizeDisplayText(target.trim()))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const target of targets) {
    const at = context.indexOf(target);
    if (at >= 0) return context.slice(0, at) + BLANK + context.slice(at + target.length);
  }
  return null;
}

function promptDetail(entry: VocabularyEntry) {
  return [capitalize(partOfSpeech(entry)), entry.definition?.hanja ?? ""].filter(Boolean).join(" · ");
}

function availableModes(entry: VocabularyEntry): ReviewMode[] {
  const modes: ReviewMode[] = [];
  if (formatMeaning(entry)) modes.push("word-meaning", "meaning-word");
  if (clozeContext(entry)) modes.push("cloze");
  return modes;
}

/**
 * One card per word, rotating the prompt mode by position so a session
 * mixes recall directions. Words that can form no card (no meaning and
 * the word does not appear in its context) are skipped.
 */
export function buildCards(entries: VocabularyEntry[]): ReviewCard[] {
  const cards: ReviewCard[] = [];
  entries.forEach((entry, position) => {
    const modes = availableModes(entry);
    if (!modes.length) return;
    const mode = modes[position % modes.length];
    const meaning = formatMeaning(entry) || null;
    cards.push({
      entry,
      mode,
      prompt:
        mode === "word-meaning"
          ? displayWord(entry)
          : mode === "meaning-word"
            ? (meaning ?? "")
            : (clozeContext(entry) ?? ""),
      promptDetail: promptDetail(entry),
      meaning,
      word: displayWord(entry),
    });
  });
  return cards;
}
