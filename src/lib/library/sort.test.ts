import { describe, expect, it } from "vitest";
import type { DocumentSummary, VideoSummary } from "./commands";
import { isLibrarySort, sortDocuments, sortVideos } from "./sort";

const document = (id: number, title: string): DocumentSummary => ({
  id,
  title,
  pdf: false,
  thumbnailUrl: null,
  position: 0,
});

const video = (id: number, title: string, watchedAt: number | null): VideoSummary => ({
  id,
  title,
  seconds: 0,
  duration: 100,
  thumbnailUrl: null,
  watchedAt,
});

describe("library sorting", () => {
  it("validates stored preferences", () => {
    expect(isLibrarySort("recent")).toBe(true);
    expect(isLibrarySort("title")).toBe(true);
    expect(isLibrarySort("shuffle")).toBe(false);
    expect(isLibrarySort(null)).toBe(false);
  });

  it("orders documents by import recency or title without mutating input", () => {
    const items = [document(1, "Beta"), document(3, "alpha"), document(2, "Beta")];
    expect(sortDocuments(items, "recent").map((item) => item.id)).toEqual([3, 2, 1]);
    expect(sortDocuments(items, "title").map((item) => item.id)).toEqual([3, 2, 1]);
    expect(items.map((item) => item.id)).toEqual([1, 3, 2]);
  });

  it("orders videos by last watched with unwatched last, or by displayed title", () => {
    const items = [video(1, "Beta", null), video(2, "alpha", 50), video(3, "Gamma", 50)];
    expect(sortVideos(items, "recent").map((item) => item.id)).toEqual([3, 2, 1]);
    expect(sortVideos(items, "title").map((item) => item.id)).toEqual([2, 1, 3]);
    expect(items.map((item) => item.id)).toEqual([1, 2, 3]);
  });
});
