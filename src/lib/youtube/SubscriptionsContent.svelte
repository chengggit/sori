<script lang="ts">
  import { untrack, tick } from "svelte";
  import { Trash2, Plus } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { normalizeDisplayText } from "$lib/text";
  import ChannelAvatar from "./ChannelAvatar.svelte";
  import type { Subscriptions } from "./subscriptions.svelte";
  let { model, active = true }: { model: Subscriptions; active?: boolean } = $props();
  const discovery = $derived(model.discovery);
  const listId = $props.id();
  let focused = $state(false);
  let composing = $state(false);
  let dismissed = $state(false);
  let selected = $state(-1);
  let input: HTMLInputElement | null = $state(null);
  let searchForm: HTMLFormElement | null = $state(null);
  let popup: HTMLDivElement | null = $state(null);
  $effect(() => {
    if (!showSuggestions || !popup || !searchForm) return;
    const panel = popup,
      anchor = searchForm;
    function position() {
      const rect = anchor.getBoundingClientRect();
      const scale = Number.parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
      const below = innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const upward = below < 160 && above > below;
      panel.style.left = `${rect.left / scale}px`;
      panel.style.top = `${(upward ? rect.top - 6 : rect.bottom + 6) / scale}px`;
      panel.style.width = `${rect.width / scale}px`;
      panel.style.maxHeight = `${Math.max(40, Math.min(200, (upward ? above : below) / scale))}px`;
      panel.style.transform = upward ? "translateY(-100%)" : "none";
    }
    panel.showPopover();
    position();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      panel.hidePopover();
    };
  });
  const showSuggestions = $derived(focused && !dismissed && (model.searching || model.searched));
  $effect(() => {
    const query = model.channelInput;
    const enabled =
      active &&
      focused &&
      (!composing || /[\uac00-\ud7a3]$/u.test(query.trim())) &&
      discovery.hasKey &&
      !model.changingSubscriptions;
    untrack(() => {
      selected = -1;
      model.suggest(query, enabled);
    });
    return () => model.cancelSuggestions();
  });
  function added(id: string) {
    return discovery.channels.some((channel) => channel.channelId === id);
  }
  async function choose(index: number) {
    const result = model.suggestions[index];
    if (!result || added(result.channelId)) return;
    dismissed = true;
    await model.addChannel(result.channelId);
    input?.focus();
  }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Escape" && showSuggestions) {
      event.preventDefault();
      event.stopPropagation();
      dismissed = true;
      model.cancelSuggestions();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!model.suggestions.length) return;
      event.preventDefault();
      dismissed = false;
      selected =
        selected < 0
          ? event.key === "ArrowDown"
            ? 0
            : model.suggestions.length - 1
          : (selected + (event.key === "ArrowDown" ? 1 : model.suggestions.length - 1)) %
            model.suggestions.length;
      void tick().then(() =>
        document.getElementById(`${listId}-${selected}`)?.scrollIntoView({ block: "nearest" }),
      );
    }
    if (event.key === "Enter" && showSuggestions && selected >= 0) {
      event.preventDefault();
      void choose(selected);
    }
  }

  $effect(() => {
    const channels = discovery.channels;
    if (active) untrack(() => void model.loadChannelProfiles(channels));
  });
</script>

<div class="subscriptions-body">
  <form
    bind:this={searchForm}
    class="relative flex flex-wrap gap-2"
    onsubmit={(event) => {
      event.preventDefault();
      void model.addChannel();
    }}
  >
    <div class="channel-search">
      <Input
        bind:ref={input}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showSuggestions}
        aria-controls={showSuggestions ? listId : undefined}
        aria-activedescendant={showSuggestions && selected >= 0 ? `${listId}-${selected}` : undefined}
        aria-label="YouTube channel"
        placeholder="Search channels, @handle or link"
        bind:value={model.channelInput}
        disabled={model.changingSubscriptions}
        autocomplete="off"
        onfocus={() => {
          focused = true;
          dismissed = false;
        }}
        onblur={() => {
          focused = false;
        }}
        oninput={() => (dismissed = false)}
        oncompositionstart={() => (composing = true)}
        oncompositionend={() => (composing = false)}
        onkeydown={keydown}
      />
    </div>
    <Button
      type="submit"
      disabled={model.changingSubscriptions || !discovery.hasKey || !model.channelInput.trim()}
    >
      <Plus size={15} />{model.changingSubscriptions ? "Updating…" : "Add channel"}
    </Button>
    {#if showSuggestions}
      <div class="suggestions" popover="manual" bind:this={popup}>
        {#if model.searching}<p role="status">Searching channels…</p>
        {:else if model.searchError}<p role="alert">{model.searchError}</p>
        {:else if !model.suggestions.length}<p role="status">
            No channels found. Try another name or paste a channel link.
          </p>{/if}
        <div id={listId} role="listbox" aria-label="Channel suggestions">
          {#each model.suggestions as result, index (result.channelId)}
            <button
              type="button"
              role="option"
              id={`${listId}-${index}`}
              aria-selected={selected === index}
              aria-label={`${added(result.channelId) ? "Added" : "Add"} ${normalizeDisplayText(result.title)}`}
              aria-disabled={added(result.channelId)}
              class:highlighted={selected === index}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => void choose(index)}
            >
              <ChannelAvatar title={result.title} url={result.thumbnail ?? undefined} />
              <span class="min-w-0 flex-1 text-left">
                <span class="block truncate font-medium">
                  {normalizeDisplayText(result.title)}
                </span>{#if result.handle}<span class="block truncate text-xs text-muted-foreground">
                    {normalizeDisplayText(result.handle)}
                  </span>{/if}
              </span>
              <span class="text-xs text-muted-foreground">
                {added(result.channelId) ? "Added" : "Add"}
              </span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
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
          <p class="min-w-0 flex-1 truncate font-medium">{normalizeDisplayText(channel.title)}</p>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${normalizeDisplayText(channel.title)}`}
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

<style>
  .subscriptions-body {
    font-family: var(--font-mixed);
    display: grid;
    align-content: start;
    gap: 16px;
    padding: 0 16px 20px;
  }
  .channel-search {
    position: relative;
    min-width: 180px;
    flex: 1;
  }
  .suggestions {
    font-family: var(--font-mixed);
    position: fixed;
    inset: auto;
    margin: 0;
    pointer-events: auto;
    max-height: 200px;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--card);
    box-shadow: 0 8px 24px #0002;
  }
  .suggestions p {
    padding: 10px;
    font-size: 13px;
    color: var(--muted-foreground);
  }
  .suggestions button {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    width: 100%;
    border-radius: 8px;
  }
  .suggestions button:hover,
  .suggestions button.highlighted {
    background: var(--accent-soft);
  }
  .suggestions button[aria-disabled="true"] {
    opacity: 0.6;
  }
  .channel-list {
    max-height: min(204px, 45vh);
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
