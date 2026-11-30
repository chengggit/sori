import { Discovery } from "$lib/home/discovery.svelte";
import type { YouTubeVideo } from "$lib/youtube/commands";
import { Subscriptions } from "$lib/youtube/subscriptions.svelte";

export type Selection = { kind: "search"; query: string; label: string };
type Snapshot = {
  selection: Selection;
  videos: YouTubeVideo[];
  query: string;
  nextPage: string;
  hasKey: boolean;
  scroll: number;
  at: number;
};
let previous: Snapshot | undefined;
/** UI request state only; subscriptions, settings and network access stay in Rust. */
export class Explore extends Subscriptions {
  constructor() {
    super(new Discovery());
  }
  selection = $state<Selection | null>(null);
  restoreScroll = 0;
  async initialize() {
    await this.discovery.ready;
    if (!this.alive || !previous) return;
    if (previous.hasKey !== this.discovery.hasKey || Date.now() - previous.at > 15 * 60_000) return;
    this.selection = previous.selection;
    this.discovery.videos = previous.videos;
    this.discovery.query = previous.query;
    this.discovery.nextPage = previous.nextPage;
    this.restoreScroll = previous.scroll;
  }
  destroy(scroll: number) {
    if (this.selection && !this.discovery.loading) {
      previous = {
        selection: { ...this.selection },
        videos: this.discovery.videos.map((video) => ({ ...video })),
        query: this.discovery.query,
        nextPage: this.discovery.nextPage,
        hasKey: this.discovery.hasKey,
        scroll,
        at: Date.now(),
      };
    }
    this.alive = false;
    this.discovery.destroy();
  }
  browse(query: string, label = query) {
    const trimmed = query.trim();
    if (!trimmed) return Promise.resolve();
    this.selection = { kind: "search", query: trimmed, label };
    return this.discovery.load(trimmed);
  }
  retry() {
    return this.discovery.videos.length && this.discovery.hasMore
      ? this.more()
      : this.selection
        ? this.discovery.refresh(this.selection.query)
        : Promise.resolve();
  }
  more() {
    if (
      !this.selection ||
      !this.discovery.hasMore ||
      this.discovery.loading ||
      this.discovery.loadingMore
    )
      return;
    return this.discovery.load(this.discovery.query, true);
  }
}
