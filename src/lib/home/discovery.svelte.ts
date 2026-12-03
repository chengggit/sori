import { tick } from "svelte";
import { platform } from "../../platform";
import { mixSubscriptionFeed } from "../youtube/feed";
import { videoDetails } from "../youtube/profile-cache";
import {
  searchYouTube,
  subscriptionFeed,
  subscriptions,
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
  query = $state("");
  nextPage = $state("");
  tokens = $state<Record<string, string>>({});
  private generation = 0;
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
    return !!this.nextPage || Object.values(this.tokens).some(Boolean);
  }
  destroy() {
    this.stopSettings();
    this.generation++;
    this.configurationGeneration++;
    this.alive = false;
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
      this.tokens = {};
    }
    this.query = nextQuery;
    this.error = "";
    this.notice = "";
    this.loading = !append;
    this.loadingMore = append;
    if (refreshConfiguration) this.refreshConfiguration();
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
    const requestedTokens: Record<string, string> = append ? { ...this.tokens } : {};
    const reply = this.query
      ? await searchYouTube(this.query, requestedPage)
      : await subscriptionFeed(requestedTokens);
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
      nextPageTokens?: Record<string, string>;
    };
    const seen = new Set<string>();
    this.videos = [...(append ? this.videos : []), ...data.videos].filter(
      (video) => !seen.has(video.id) && !!seen.add(video.id),
    );
    if (!this.query && !append) this.videos = mixSubscriptionFeed(this.videos);
    this.nextPage = data.nextPageToken === requestedPage ? "" : (data.nextPageToken ?? "");
    this.tokens = Object.fromEntries(
      Object.entries(data.nextPageTokens ?? {}).filter(
        ([id, token]) => !!token && token !== requestedTokens[id],
      ),
    );
    // Warm the shared avatar cache so scrolling a loaded feed does not show
    // a placeholder while each card fetches its own watch page.
    for (const video of this.videos) void videoDetails(video.id);
    if (!this.videos.length) this.notice = "No videos found.";
  }
}
