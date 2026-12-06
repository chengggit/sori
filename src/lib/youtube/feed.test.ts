import { describe, expect, it } from "vitest";
import { isFeedOrder, mixSubscriptionFeed, orderFeed } from "./feed";
import type { YouTubeVideo } from "./commands";

const videos: YouTubeVideo[] = Array.from({ length: 6 }, (_, i) => ({
  id: `video${i}`,
  title: `Upload ${i}`,
  channel: i % 2 ? "Channel A" : "Channel B",
  publishedAt: `2026-11-${28 - i}T00:00:00Z`,
  thumbnail: "",
}));

describe("subscription feed ordering", () => {
  it("pins the newest upload and mixes the tail across subscribed channels without modifying source data", () => {
    const original = videos.map((video) => video.id);
    const first = mixSubscriptionFeed(videos, () => 0);
    const refreshed = mixSubscriptionFeed(videos, () => 0.9999);
    expect(first[0]).toBe(videos[0]);
    expect(refreshed[0]).toBe(videos[0]);
    expect(first.map((video) => video.id)).not.toEqual(refreshed.map((video) => video.id));
    expect(first.map((video) => video.id).sort()).toEqual([...original].sort());
    expect(videos.map((video) => video.id)).toEqual(original);
    expect(first).toContain(videos[2]); // Preserve original metadata and objects.
  });
  it("handles feeds too small to shuffle", () => {
    for (const size of [0, 1, 2]) {
      const input = videos.slice(0, size);
      expect(mixSubscriptionFeed(input, () => 0)).toEqual(input);
    }
  });
});

describe("feed order", () => {
  it("keeps backend order for newest without changing the source", () => {
    const newest = orderFeed(videos, "newest");
    expect(newest).toEqual(videos);
    expect(newest).not.toBe(videos);
    expect(newest[0]).toBe(videos[0]);
  });

  it("pins and mixes only for the shuffle order", () => {
    const mixed = orderFeed(videos, "shuffle", () => 0.9999);
    expect(mixed[0]).toBe(videos[0]);
    expect(mixed.map((video) => video.id).sort()).toEqual(videos.map((video) => video.id).sort());
  });

  it("accepts only known stored orders", () => {
    expect(isFeedOrder("shuffle")).toBe(true);
    expect(isFeedOrder("newest")).toBe(true);
    expect(isFeedOrder("oldest")).toBe(false);
    expect(isFeedOrder(null)).toBe(false);
  });
});
