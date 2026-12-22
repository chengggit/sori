import type { DictionaryDefinition } from "../dictionary/lookup";
import type { CardStatus, FilterGroup } from "../review/filter";
import type { ReviewIntervals } from "../review/intervals";
import type { VocabularyEntry, VocabularyLexiconEntry } from "../vocabulary/types";
import type { Response } from "../../envelope";
import { platform } from "../../platform";

export type DocumentSummary = {
  id: number;
  title: string;
  pdf: boolean;
  thumbnailUrl: string | null;
  position: number;
};
export type VideoSummary = {
  id: number;
  title: string;
  seconds: number;
  duration: number;
  thumbnailUrl: string | null;
  watchedAt: number | null;
};
export type YouTubeHistoryEntry = {
  youtubeId: string;
  title: string;
  channel: string;
  seconds: number;
  duration: number;
  watchedAt: number;
};
export type LibraryState = {
  documents: DocumentSummary[];
  videos: VideoSummary[];
  vocabulary: VocabularyEntry[];
  youtubeHistory: YouTubeHistoryEntry[];
  error: string;
};

export type DocumentView = {
  content: string;
  pdfPath: string | null;
  position: number;
};

export type VocabularyDraft = {
  word: string;
  normalizedForm?: string | null;
  context: string;
  definition?: DictionaryDefinition | null;
  tags?: string[];
};

export type VocabularyEdit = {
  normalizedForm: string;
  meaning: string;
  note: string;
  tags: string[];
};

export function loadLibraryState() {
  return platform.invoke<LibraryState>("library:state");
}

export function addDocument(title: string, content: string) {
  return platform.invoke<null>("document:add", { title, content });
}

export function importDocument(path: string) {
  return platform.invoke<null>("document:import", { path });
}

export function updateDocument(id: number, title: string, content: string) {
  return platform.invoke<null>("document:update", { id, title, content });
}

export function renameDocument(id: number, title: string) {
  return platform.invoke<null>("document:rename", { id, title });
}

export function setDocumentThumbnail(id: number, path: string) {
  return platform.invoke<null>("document:setThumbnail", { id, path });
}

export function removeDocumentThumbnail(id: number) {
  return platform.invoke<null>("document:removeThumbnail", { id });
}

export function removeDocument(id: number) {
  return platform.invoke<null>("document:remove", { id });
}

export function readDocument(id: number): Promise<Response<DocumentView>> {
  return platform.invoke<DocumentView>("document:read", { id });
}

export function saveDocumentProgress(id: number, position: number) {
  return platform.invoke<null>("progress:saveDocument", { id, position });
}

export function importVideo(path: string): Promise<Response<{ id: number }>> {
  return platform.invoke<{ id: number }>("video:import", { path });
}

export function readVideo(
  id: number,
): Promise<Response<{ path: string; seconds: number; sidecar: string | null }>> {
  return platform.invoke<{ path: string; seconds: number; sidecar: string | null }>("video:read", {
    id,
  });
}

export function saveVideoSubtitles(id: number, path: string) {
  return platform.invoke<{ text: string }>("video:saveSubtitles", { id, path });
}

export function renameVideo(id: number, title: string) {
  return platform.invoke<null>("video:rename", { id, title });
}

export function setVideoThumbnail(id: number, path: string) {
  return platform.invoke<null>("video:setThumbnail", { id, path });
}

export function removeVideoThumbnail(id: number) {
  return platform.invoke<null>("video:removeThumbnail", { id });
}

export function removeVideo(id: number) {
  return platform.invoke<null>("video:remove", { id });
}

export function saveVideoProgress(id: number, seconds: number, duration: number) {
  return platform.invoke<null>("video:saveProgress", { id, seconds, duration });
}

export function saveWord(
  kind: "local" | "document" | "youtube",
  id: number | string,
  draft: VocabularyDraft,
  title = "",
): Promise<Response<VocabularyEntry>> {
  return platform.invoke<VocabularyEntry>("vocabulary:save", { kind, id, input: draft, title });
}

export function findWord(
  kind: "local" | "document" | "youtube",
  id: number | string,
  word: string,
  context: string,
): Promise<Response<VocabularyEntry | null>> {
  return platform.invoke<VocabularyEntry | null>("vocabulary:find", {
    kind,
    id,
    word,
    context,
  });
}

export function editWord(id: number, input: VocabularyEdit) {
  return platform.invoke<null>("vocabulary:edit", { id, input });
}

export function removeWord(id: number) {
  return platform.invoke<null>("vocabulary:remove", { id });
}

export function exportVocabulary(format: "json" | "csv", content: string) {
  return platform.invoke<string | null>("vocabulary:export", { format, content });
}

export function openVocabularyBackup() {
  return platform.invoke<string | null>("dialog:openVocabulary");
}

export type VocabularyImportSummary = {
  imported: number;
  skipped: number;
};

export function vocabularyLexicon(): Promise<Response<VocabularyLexiconEntry[]>> {
  return platform.invoke<VocabularyLexiconEntry[]>("vocabulary:lexicon");
}

export function importVocabulary(path: string) {
  return platform.invoke<VocabularyImportSummary>("vocabulary:import", { path });
}

export type ReviewGrade = "again" | "hard" | "good" | "easy";

export type ReviewSessionCard = VocabularyEntry & {
  intervals?: ReviewIntervals;
  isNew?: boolean;
};

export type ReviewSummary = {
  due: number;
  dueReviews: number;
  newWords: number;
  newAvailable: number;
};

export type ReviewSettings = {
  newCardsPerDay: number;
  sessionLimit: number;
};

export type ReviewState = {
  vocabularyId: number;
  ease: number;
  intervalSeconds: number;
  repetitions: number;
  lapses: number;
  dueAt: number | null;
  lastReviewedAt: number | null;
  reviewCount: number;
  introducedAt?: number | null;
};

export type ReviewDeck = {
  key: string;
  name: string;
  filter: FilterGroup;
  totalWords: number;
  newWords: number;
  learningWords: number;
  dueReviews: number;
};

export type CreateCardInput = {
  word: string;
  partOfSpeech: string;
  definition: string;
  exampleSentence?: string | null;
  tags: string[];
  status: CardStatus;
};

export type CreateDeckInput = {
  name: string;
  filter: FilterGroup;
};

export type UpdateDeckInput = CreateDeckInput & {
  key: string;
};

export type ReviewOverview = ReviewSummary & {
  savedWords: number;
  decks: ReviewDeck[];
};

export function reviewSummary() {
  return platform.invoke<ReviewSummary>("review:summary");
}

export function reviewSettings() {
  return platform.invoke<ReviewSettings>("review:settings");
}

export function saveReviewSettings(input: ReviewSettings) {
  return platform.invoke<ReviewSettings>("review:saveSettings", input);
}

export function reviewOverview() {
  return platform.invoke<ReviewOverview>("review:overview");
}

export function reviewSession(deck: string | null = null) {
  return platform.invoke<ReviewSessionCard[]>("review:session", deck === null ? {} : { deck });
}

export function reviewGrade(id: number, grade: ReviewGrade) {
  return platform.invoke<ReviewState>("review:grade", { id, grade });
}

export function reviewUndo() {
  return platform.invoke<number | null>("review:undo");
}

export function createCard(input: CreateCardInput) {
  return platform.invoke<VocabularyEntry>("vocabulary:create", input);
}

export function createDeck(input: CreateDeckInput) {
  return platform.invoke<ReviewDeck>("review:createDeck", input);
}

export function updateDeck(input: UpdateDeckInput) {
  return platform.invoke<ReviewDeck>("review:updateDeck", input);
}

export function deleteDeck(key: string) {
  return platform.invoke<null>("review:deleteDeck", { key });
}
