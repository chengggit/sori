import type { YouTubeVideo } from "./commands";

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
