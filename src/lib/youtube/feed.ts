import type { YouTubeVideo } from "./commands";
import { publishedTimestamp } from "./video-stats";

export type FeedOrder = "shuffle" | "newest";

/** Sort videos across channels by published date, keeping unknown dates last. */
export function newestFirst(videos: YouTubeVideo[], now = Date.now()): YouTubeVideo[] {
  return [...videos].sort((left, right) => {
    const leftTime = publishedTimestamp(left.publishedAt, now);
    const rightTime = publishedTimestamp(right.publishedAt, now);
    if (leftTime == null && rightTime == null) return 0;
    if (leftTime == null) return 1;
    if (rightTime == null) return -1;
    return rightTime - leftTime;
  });
}

/** Rust supplies uploads per channel. Keep the newest, then mix the remaining channels' videos. */
export function mixSubscriptionFeed(videos: YouTubeVideo[], random = Math.random): YouTubeVideo[] {
  const mixed = [...videos];
  // Fisher–Yates over the tail only, keeping the newest upload pinned first.
  for (let i = mixed.length - 1; i > 1; i--) {
    const j = 1 + Math.floor(random() * i);
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

/** Apply a feed order without changing the supplied videos. */
export function orderFeed(
  videos: YouTubeVideo[],
  order: FeedOrder,
  random = Math.random,
): YouTubeVideo[] {
  const newest = newestFirst(videos);
  return order === "newest" ? newest : mixSubscriptionFeed(newest, random);
}

export function isFeedOrder(value: unknown): value is FeedOrder {
  return value === "shuffle" || value === "newest";
}
