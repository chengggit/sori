import { normalizeDisplayText } from "../text";
import { partOfSpeech } from "./entries";
import type { VocabularyEntry } from "./types";

export const VOCABULARY_EXPORT_FORMAT = "sori-vocabulary";
export const VOCABULARY_EXPORT_VERSION = 1;

export type VocabularyExportFormat = "json" | "csv";

export type ExportedVocabularyWord = {
  word: string;
  normalizedForm: string | null;
  meaning: string | null;
  partOfSpeech: string | null;
  hanja: string | null;
  context: string;
  sourceTitle: string;
  tags: string[];
  note: string | null;
  savedAt: string;
};

function optionalText(value: string | null | undefined) {
  return value && value.trim() ? normalizeDisplayText(value) : null;
}

function savedAt(timestamp: number) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  const date = new Date(timestamp * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

function exportWord(entry: VocabularyEntry): ExportedVocabularyWord {
  return {
    word: normalizeDisplayText(entry.word),
    normalizedForm: optionalText(entry.normalizedForm),
    meaning: optionalText(entry.definition?.text),
    partOfSpeech: partOfSpeech(entry) || null,
    hanja: optionalText(entry.definition?.hanja),
    context: normalizeDisplayText(entry.context),
    sourceTitle: normalizeDisplayText(entry.sourceTitle),
    tags: [...entry.tags],
    note: optionalText(entry.definition?.note),
    savedAt: savedAt(entry.createdAt),
  };
}

/** Versioned JSON backup of saved words, in the order given (the current view). */
export function vocabularyJson(entries: VocabularyEntry[], exportedAt = new Date()) {
  return `${JSON.stringify(
    {
      format: VOCABULARY_EXPORT_FORMAT,
      version: VOCABULARY_EXPORT_VERSION,
      exportedAt: exportedAt.toISOString(),
      words: entries.map(exportWord),
    },
    null,
    2,
  )}\n`;
}

const csvColumns: { header: string; value: (word: ExportedVocabularyWord) => string }[] = [
  { header: "Word", value: (word) => word.word },
  { header: "Normalized form", value: (word) => word.normalizedForm ?? "" },
  { header: "Meaning", value: (word) => word.meaning ?? "" },
  { header: "Part of speech", value: (word) => word.partOfSpeech ?? "" },
  { header: "Hanja", value: (word) => word.hanja ?? "" },
  { header: "Context", value: (word) => word.context },
  { header: "Source title", value: (word) => word.sourceTitle },
  { header: "Tags", value: (word) => word.tags.join("; ") },
  { header: "Note", value: (word) => word.note ?? "" },
  { header: "Saved at", value: (word) => word.savedAt },
];

function csvField(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Spreadsheet-friendly CSV of saved words, with a UTF-8 BOM for Excel. */
export function vocabularyCsv(entries: VocabularyEntry[]) {
  const rows = entries.map((entry) => {
    const word = exportWord(entry);
    return csvColumns.map((column) => csvField(column.value(word))).join(",");
  });
  const header = csvColumns.map((column) => csvField(column.header)).join(",");
  return `\ufeff${[header, ...rows].join("\r\n")}\r\n`;
}

export function vocabularyExport(
  entries: VocabularyEntry[],
  format: VocabularyExportFormat,
  exportedAt = new Date(),
) {
  return format === "json" ? vocabularyJson(entries, exportedAt) : vocabularyCsv(entries);
}
