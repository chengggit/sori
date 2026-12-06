import { describe, expect, it } from "vitest";
import { isFeedOrder, mixSubscriptionFeed, newestFirst, orderFeed } from "./feed";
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
  it("sorts all channels by published date without changing the source", () => {
    const interleaved: YouTubeVideo[] = [
      { id: "a", title: "A", channel: "Channel A", thumbnail: "", publishedAt: "2 days ago" },
      { id: "b", title: "B", channel: "Channel B", thumbnail: "", publishedAt: "5일 전" },
      { id: "c", title: "C", channel: "Channel A", thumbnail: "", publishedAt: "3 hours ago" },
      { id: "d", title: "D", channel: "Channel B", thumbnail: "", publishedAt: "2026-12-02T00:00:00Z" },
      { id: "e", title: "E", channel: "Channel A", thumbnail: "", publishedAt: "unknown" },
    ];
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(newestFirst(interleaved, now).map((video) => video.id)).toEqual(["c", "a", "d", "b", "e"]);
    expect(interleaved.map((video) => video.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("sorts newest without changing the source", () => {
    const newest = orderFeed(videos, "newest");
    expect(newest).toEqual(videos);
    expect(newest).not.toBe(videos);
    expect(newest[0]).toBe(videos[0]);
  });

  it("pins the actual newest upload before shuffling", () => {
    const interleaved: YouTubeVideo[] = [
      { id: "old", title: "Old", channel: "Channel A", thumbnail: "", publishedAt: "1 week ago" },
      { id: "new", title: "New", channel: "Channel B", thumbnail: "", publishedAt: "1 hour ago" },
      { id: "mid", title: "Mid", channel: "Channel A", thumbnail: "", publishedAt: "2 days ago" },
    ];
    expect(orderFeed(interleaved, "shuffle", () => 0)[0].id).toBe("new");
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
