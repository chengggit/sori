import type { YouTubeVideo } from "./commands";

export type FeedOrder = "mixed" | "newest";

export const feedOrders: { value: FeedOrder; label: string }[] = [
  { value: "mixed", label: "Mixed" },
  { value: "newest", label: "Newest" },
];

/** Rust supplies newest-first uploads. Keep the newest, then mix the remaining channels' videos. */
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
  return order === "newest" ? [...videos] : mixSubscriptionFeed(videos, random);
}

export function isFeedOrder(value: unknown): value is FeedOrder {
  return value === "mixed" || value === "newest";
}
