import type { Discovery } from "$lib/home/discovery.svelte";
import { channelProfiles, addSubscription, removeSubscription, type Subscription } from "./commands";

const profileCache = new Map<string, string>();

export class Subscriptions {
  constructor(public discovery: Discovery) {}
  protected alive = true;
  dispose() {
    this.alive = false;
  }
  channelInput = $state("");
  profileUrls = $state<Record<string, string>>({});
  profileError = $state("");
  private profilePending = new Set<string>();
  async loadChannelProfiles(channels: Subscription[]) {
    if (!this.discovery.hasKey) return;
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
  async addChannel() {
    if (this.changingSubscriptions || !this.discovery.hasKey || !this.channelInput.trim()) return;
    this.changingSubscriptions = true;
    this.subscriptionError = "";
    const reply = await addSubscription(this.channelInput.trim());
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
