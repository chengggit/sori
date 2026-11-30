<script lang="ts">
  import { untrack } from "svelte";
  import { Trash2, Plus } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Sheet from "$lib/components/ui/sheet";
  import ChannelAvatar from "./ChannelAvatar.svelte";
  import type { Subscriptions } from "./subscriptions.svelte";
  let {
    open = $bindable(false),
    model,
    onClose = () => {},
  }: { open?: boolean; model: Subscriptions; onClose?: () => void } = $props();
  const discovery = $derived(model.discovery);
  $effect(() => {
    const channels = discovery.channels;
    if (open) untrack(() => void model.loadChannelProfiles(channels));
  });
</script>

<Sheet.Root
  bind:open
  onOpenChange={(value) => {
    if (!value) onClose();
  }}
>
  <Sheet.Content
    class="w-[560px] max-w-[calc(100vw-32px)] rounded-2xl border-transparent gap-0 pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
  >
    <Sheet.Header>
      <Sheet.Title>Subscriptions</Sheet.Title><Sheet.Description>
        Add YouTube channels to build your feed.
      </Sheet.Description>
    </Sheet.Header>
    <div class="subscriptions-body">
      <form
        class="flex flex-wrap gap-2"
        onsubmit={(event) => {
          event.preventDefault();
          void model.addChannel();
        }}
      >
        <Input
          class="min-w-0 flex-1"
          aria-label="YouTube channel"
          placeholder="Channel link, @handle or channel ID"
          bind:value={model.channelInput}
          disabled={model.changingSubscriptions}
        /><Button
          type="submit"
          disabled={model.changingSubscriptions || !discovery.hasKey || !model.channelInput.trim()}
        >
          <Plus size={15} />{model.changingSubscriptions ? "Updating…" : "Add channel"}
        </Button>
      </form>
      {#if !discovery.hasKey}<p class="text-sm text-muted-foreground">
          Adding a channel requires a YouTube API key in <a href="#/settings" class="underline">
            Settings
          </a>.
        </p>{/if}
      {#if model.subscriptionError}<p class="text-sm text-destructive" role="alert">
          {model.subscriptionError}
        </p>{/if}
      {#if discovery.channelsError}<div role="alert" class="text-sm text-destructive">
          <p>{discovery.channelsError}</p>
          <Button variant="outline" size="sm" onclick={() => void model.reloadConfiguration()}>
            Retry subscriptions
          </Button>
        </div>{/if}
      {#if model.profileError}<div
          class="flex items-center justify-between gap-2 text-xs text-muted-foreground"
        >
          <p>{model.profileError}</p>
          <Button
            variant="ghost"
            size="sm"
            onclick={() => void model.loadChannelProfiles(discovery.channels)}
          >
            Retry pictures
          </Button>
        </div>{/if}
      {#if discovery.channels.length}<ul class="channel-list">
          {#each discovery.channels as channel (channel.channelId)}<li>
              <ChannelAvatar title={channel.title} url={model.profileUrls[channel.channelId]} />
              <p class="min-w-0 flex-1 truncate font-medium">{channel.title}</p>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${channel.title}`}
                disabled={model.changingSubscriptions}
                onclick={() => void model.removeChannel(channel)}
              >
                <Trash2 size={15} />
              </Button>
            </li>{/each}
        </ul>
      {:else if !discovery.channelsError}<p class="text-sm text-muted-foreground">
          No subscriptions yet.
        </p>{/if}
    </div>
  </Sheet.Content>
</Sheet.Root>

<style>
  .subscriptions-body {
    display: grid;
    gap: 16px;
    padding: 0 16px 20px;
  }
  .channel-list {
    max-height: 45vh;
    overflow: auto;
    display: grid;
    gap: 6px;
  }
  .channel-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px 12px;
    font-size: 14px;
  }
</style>
