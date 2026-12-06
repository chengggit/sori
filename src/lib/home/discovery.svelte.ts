import { tick } from "svelte";
import { platform } from "../../platform";
import { orderFeed, type FeedOrder } from "../youtube/feed";
import { loadFeedOrder, saveFeedOrder } from "../youtube/feed-order";
import {
  feedFailureNotice,
  searchYouTube,
  subscriptionFeed,
  subscriptions,
  type FeedFailure,
  type YouTubeVideo,
  type Subscription,
} from "../youtube/commands";

/** One owner for feed/search requests; obsolete replies never replace current results. */
export class Discovery {
  videos = $state<YouTubeVideo[]>([]);
  loading = $state(false);
  loadingMore = $state(false);
  error = $state("");
  notice = $state("");
  partialError = $state("");
  query = $state("");
  feedOrder = $state<FeedOrder>(loadFeedOrder());
  nextPage = $state("");
  private generation = 0;
  private feedSource: YouTubeVideo[] = [];
  ready: Promise<void>;
  channels = $state<Subscription[]>([]);
  configured = $state(false);
  channelsError = $state("");
  private configurationGeneration = 0;
  private alive = true;
  private stopSettings: () => void;
  constructor() {
    this.ready = this.configure();
    this.stopSettings = platform.onEvent("settings-changed", () => {
      this.generation++;
      this.loading = this.loadingMore = false;
      void this.refreshConfiguration();
    });
  }
  private async configure() {
    const generation = ++this.configurationGeneration;
    const channels = await subscriptions();
    if (!this.alive || generation !== this.configurationGeneration) return;
    if (channels.ok) this.channels = channels.data ?? [];
    this.channelsError = channels.ok ? "" : channels.error;
    this.configured = true;
  }
  refreshConfiguration() {
    this.ready = this.configure();
    return this.ready;
  }
  get hasMore() {
    return !!this.nextPage;
  }
  destroy() {
    this.stopSettings();
    this.generation++;
    this.configurationGeneration++;
    this.alive = false;
  }
  setFeedOrder(order: FeedOrder) {
    if (order === this.feedOrder) return;
    this.feedOrder = order;
    saveFeedOrder(order);
    if (this.feedSource.length) this.videos = orderFeed(this.feedSource, order);
  }
  refresh(query = this.query) {
    return this.load(query, false, true);
  }
  async load(query = "", append = false, refreshConfiguration = false) {
    const generation = ++this.generation;
    const started = Date.now();
    const nextQuery = query.trim();
    if (!append) {
      if (nextQuery !== this.query) this.videos = [];
      this.nextPage = "";
    }
    this.query = nextQuery;
    this.error = "";
    this.notice = "";
    this.partialError = "";
    this.loading = !append;
    this.loadingMore = append;
    // The refreshed configuration is awaited below through `this.ready`.
    if (refreshConfiguration) void this.refreshConfiguration();
    // Flush the busy state before a fast reply can clear it, so the spinner is visible.
    await tick();
    await this.ready;
    if (generation !== this.generation) return;
    if (!this.query && this.channelsError) {
      this.error = this.channelsError;
      this.loading = this.loadingMore = false;
      return;
    }
    if (!this.query && !this.channels.length) {
      this.notice = "Subscribe to channels to build your feed, or search YouTube.";
      this.videos = [];
      this.loading = this.loadingMore = false;
      return;
    }
    const requestedPage = append ? this.nextPage : "";
    const reply = this.query
      ? await searchYouTube(this.query, requestedPage)
      : await subscriptionFeed();
    if (generation !== this.generation) return;
    // Keep the spinner up briefly so quick refreshes still show feedback.
    const remaining = 320 - (Date.now() - started);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    if (generation !== this.generation) return;
    this.loading = this.loadingMore = false;
    if (!reply.ok || !reply.data) {
      this.error = reply.error || "Could not load videos. Try again.";
      return;
    }
    const data = reply.data as {
      videos: YouTubeVideo[];
      nextPageToken?: string;
      failures?: FeedFailure[];
    };
    this.partialError = !this.query && data.failures?.length ? feedFailureNotice(data.failures) : "";
    // Local deduplication for one reply; not reactive state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const seen = new Set<string>();
    this.videos = [...(append ? this.videos : []), ...data.videos].filter(
      (video) => !seen.has(video.id) && !!seen.add(video.id),
    );
    if (!this.query && !append) {
      this.feedSource = this.videos;
      this.videos = orderFeed(this.feedSource, this.feedOrder);
    }
    this.nextPage = data.nextPageToken === requestedPage ? "" : (data.nextPageToken ?? "");
    if (!this.videos.length) this.notice = "No videos found.";
  }
}
