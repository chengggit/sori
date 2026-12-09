import { displayTitle, normalizeDisplayText } from "../text";
import type { DocumentSummary, VideoSummary } from "./commands";

export type LibrarySort = "recent" | "title";

const storageKey = "sori-library-sort";

/** Sort preference shared by both shelves; invalid stored values fall back. */
export function loadLibrarySort(): LibrarySort {
  const stored: unknown = localStorage.getItem(storageKey);
  return isLibrarySort(stored) ? stored : "recent";
}

export function saveLibrarySort(sort: LibrarySort) {
  localStorage.setItem(storageKey, sort);
}

export function isLibrarySort(value: unknown): value is LibrarySort {
  return value === "recent" || value === "title";
}

function byTitle(left: string, right: string): number {
  return normalizeDisplayText(left).localeCompare(normalizeDisplayText(right));
}

/** Documents keep import order (newest first) unless sorted by title. */
export function sortDocuments(items: DocumentSummary[], sort: LibrarySort): DocumentSummary[] {
  if (sort === "recent") return [...items].sort((a, b) => b.id - a.id);
  return [...items].sort((a, b) => byTitle(a.title, b.title) || b.id - a.id);
}

/** Videos sort by last-watched (never-watched last), or by displayed title. */
export function sortVideos(items: VideoSummary[], sort: LibrarySort): VideoSummary[] {
  if (sort === "title") {
    return [...items].sort(
      (a, b) => byTitle(displayTitle(a.title), displayTitle(b.title)) || b.id - a.id,
    );
  }
  return [...items].sort(
    (a, b) => (b.watchedAt ?? -Infinity) - (a.watchedAt ?? -Infinity) || b.id - a.id,
  );
}
