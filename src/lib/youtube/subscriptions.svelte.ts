import type { Discovery } from "$lib/home/discovery.svelte";
import { channelProfiles, addSubscription, removeSubscription, type Subscription } from "./commands";
import { searchChannels, type ChannelSuggestion } from "./commands";

// Module-level picture cache; it never drives rendering directly.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const profileCache = new Map<string, string>();

export class Subscriptions {
  constructor(public discovery: Discovery) {}
  protected alive = true;
  dispose() {
    this.alive = false;
    this.cancelSuggestions();
  }
  suggestions = $state<ChannelSuggestion[]>([]);
  searching = $state(false);
  searchError = $state("");
  searched = $state(false);
  private searchGeneration = 0;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  // Debounced search cache; it never drives rendering directly.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private searchCache = new Map<string, { at: number; results: ChannelSuggestion[] }>();
  cancelSuggestions() {
    clearTimeout(this.searchTimer);
    this.searchGeneration++;
    this.searching = false;
    this.suggestions = [];
    this.searchError = "";
    this.searched = false;
  }
  suggest(input: string, enabled: boolean) {
    this.cancelSuggestions();
    const query = input.trim();
    if (
      !enabled ||
      (Array.from(query).length < 2 && !/[\uac00-\ud7a3]/u.test(query)) ||
      query.length > 250 ||
      /^(?:https?:\/\/|(?:www\.)?youtube\.com\/|UC[\w-]{22}$)/i.test(query)
    )
      return;
    const generation = this.searchGeneration;
    const cached = this.searchCache.get(query);
    if (cached && Date.now() - cached.at < 5 * 60_000) {
      this.suggestions = cached.results;
      this.searched = true;
      return;
    }
    this.searching = true;
    this.searchTimer = setTimeout(() => {
      void (async () => {
        const reply = await searchChannels(query);
        if (!this.alive || generation !== this.searchGeneration) return;
        this.searching = false;
        this.searched = true;
        if (!reply.ok) this.searchError = reply.error;
        else {
          this.suggestions = reply.data ?? [];
          this.searchCache.set(query, { at: Date.now(), results: this.suggestions });
          if (this.searchCache.size > 40)
            this.searchCache.delete(this.searchCache.keys().next().value!);
        }
      })();
    }, 500);
  }
  channelInput = $state("");
  profileUrls = $state<Record<string, string>>({});
  profileError = $state("");
  // Tracks in-flight picture requests; it never drives rendering.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private profilePending = new Set<string>();
  async loadChannelProfiles(channels: Subscription[]) {
    const missing: string[] = [];
    for (const channel of channels) {
      if (profileCache.has(channel.channelId))
        this.profileUrls[channel.channelId] = profileCache.get(channel.channelId)!;
      else if (!this.profilePending.has(channel.channelId)) {
        missing.push(channel.channelId);
        this.profilePending.add(channel.channelId);
      }
    }
    this.profileError = "";
    for (let index = 0; index < missing.length; index += 50) {
      const ids = missing.slice(index, index + 50);
      const reply = await channelProfiles(ids);
      ids.forEach((id) => this.profilePending.delete(id));
      if (!this.alive) return;
      if (!reply.ok) {
        this.profileError = "Channel pictures could not be loaded.";
        continue;
      }
      for (const id of ids) {
        const url = reply.data?.[id] ?? "";
        profileCache.set(id, url);
        this.profileUrls[id] = url;
      }
      while (profileCache.size > 200) profileCache.delete(profileCache.keys().next().value!);
    }
  }
  subscriptionError = $state("");
  changingSubscriptions = $state(false);
  async reloadConfiguration() {
    await this.discovery.refreshConfiguration();
  }
  async addChannel(input = this.channelInput) {
    if (this.changingSubscriptions || !input.trim()) return;
    this.changingSubscriptions = true;
    this.subscriptionError = "";
    const reply = await addSubscription(input.trim());
    if (!this.alive) return;
    if (!reply.ok) this.subscriptionError = reply.error;
    else {
      this.channelInput = "";
      await this.reloadConfiguration();
    }
    if (this.alive) this.changingSubscriptions = false;
  }
  async removeChannel(channel: Subscription) {
    if (this.changingSubscriptions) return;
    this.changingSubscriptions = true;
    this.subscriptionError = "";
    const reply = await removeSubscription(channel.channelId);
    if (!this.alive) return;
    if (!reply.ok) this.subscriptionError = reply.error;
    else await this.reloadConfiguration();
    if (this.alive) this.changingSubscriptions = false;
  }
}
