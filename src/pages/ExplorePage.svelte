<script lang="ts">
  import { onMount, tick } from "svelte";
  import { Search, Settings, Users } from "@lucide/svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import OpenSettingsButton from "$lib/settings/OpenSettingsButton.svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import SubscriptionsDialog from "$lib/youtube/SubscriptionsDialog.svelte";
  import VideoGrid from "$lib/youtube/VideoGrid.svelte";
  import LoadingIndicator from "$lib/youtube/LoadingIndicator.svelte";
  import { Explore } from "$lib/explore/state.svelte";
  import { topics } from "$lib/explore/topics";

  const model = new Explore();
  const discovery = model.discovery;
  let query = $state("");
  let subscriptionsOpen = $state(false);
  let scroller: HTMLElement | null = null;
  let active = true;
  const busy = $derived(discovery.loading || discovery.loadingMore);
  const showEmptySubscriptions = $derived(
    discovery.configured &&
      !discovery.configurationError &&
      discovery.hasKey &&
      !model.selection &&
      !discovery.channelsError &&
      !discovery.channels.length,
  );
  onMount(() => {
    scroller = document.querySelector<HTMLElement>('[data-testid="page-content"]');
    const oldId = new URLSearchParams(location.hash.split("?")[1] ?? "").get("v");
    if (oldId && /^[\w-]{11}$/.test(oldId)) location.hash = `#/watch?v=${oldId}&from=explore`;
    void model.initialize().then(async () => {
      if (!active) return;
      query = model.selection?.kind === "search" ? model.selection.query : "";
      await tick();
      if (active && scroller) scroller.scrollTop = model.restoreScroll;
    });
    function nearEnd() {
      if (!scroller || discovery.error || busy || scroller.scrollTop <= 0) return;
      if (scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 500) void model.more();
    }
    scroller?.addEventListener("scroll", nearEnd);
    return () => {
      active = false;
      model.destroy(scroller?.scrollTop ?? 0);
      scroller?.removeEventListener("scroll", nearEnd);
    };
  });
  function browse(value: string, label = value) {
    query = value;
    void model.browse(value, label);
    if (scroller) scroller.scrollTop = 0;
  }
</script>

<div class="explore" data-testid="explore-page">
  <div class="toolbar">
    <form
      role="search"
      class="search"
      onsubmit={(event) => {
        event.preventDefault();
        if (discovery.hasKey) browse(query);
      }}
    >
      <div class="search-field">
        <Search size={16} aria-hidden="true" /><Input
          aria-label="Search YouTube"
          placeholder="Search YouTube"
          bind:value={query}
          disabled={!discovery.configured || !discovery.hasKey}
        />
      </div>
      <Button
        variant="outline"
        size="icon"
        type="submit"
        aria-label="Search"
        class="bg-card dark:bg-card"
        data-testid="youtube-search"
        disabled={!discovery.hasKey || !query.trim()}
      >
        <Search size={16} />
      </Button>
    </form>
    {#if !showEmptySubscriptions}<div class="actions">
        <Button variant="outline" onclick={() => (subscriptionsOpen = true)}>
          <Users size={15} />Subscriptions{#if discovery.channels.length}<span
              class="text-muted-foreground"
            >
              {discovery.channels.length}
            </span>{/if}
        </Button>
      </div>{/if}
  </div>
  <nav class="topics select-none" aria-label="Video topics">
    {#each topics as topic (topic.query)}<Button
        variant="outline"
        size="sm"
        class="topic"
        aria-pressed={model.selection?.kind === "search" && model.selection.query === topic.query}
        disabled={!discovery.hasKey}
        onclick={() => browse(topic.query, topic.label)}
      >
        {topic.label}
      </Button>{/each}
  </nav>
  {#if discovery.configurationError}<div class="status" role="alert">
      <p>{discovery.configurationError}</p>
      <Button variant="outline" size="sm" onclick={() => void model.reloadConfiguration()}>
        Retry settings
      </Button>
    </div>
  {:else if discovery.configured && !discovery.hasKey}
    <EmptyState
      title="Discover videos"
      description="Add a YouTube API key in Settings to search and browse topics. You can still paste a video link on Home."
    >
      {#snippet icon()}<Settings size={32} aria-hidden="true" />{/snippet}
      <OpenSettingsButton />
    </EmptyState>
  {:else if !discovery.configured}<p class="status text-muted-foreground" role="status">
      Loading Explore…
    </p>
  {:else if showEmptySubscriptions}
    <EmptyState
      title="No subscriptions yet"
      description="Subscribe to YouTube channels to build your Home feed, or choose a topic to explore."
    >
      {#snippet icon()}<Users size={32} aria-hidden="true" />{/snippet}
      <Button variant="outline" size="sm" onclick={() => (subscriptionsOpen = true)}>
        <Users size={15} />Subscriptions
      </Button>
    </EmptyState>
  {:else if !model.selection}
    <EmptyState title="Find your next video" description="Choose a topic or search for videos.">
      {#snippet icon()}<Search size={32} aria-hidden="true" />{/snippet}
    </EmptyState>
  {/if}
  <section
    class="results"
    class:loading={discovery.loading}
    aria-label={model.selection ? `Results for ${model.selection.label}` : "Videos"}
    aria-busy={busy}
    data-testid="youtube-results"
  >
    {#if discovery.error}<div class="status" role="alert">
        <p>{discovery.error}</p>
        <Button variant="outline" size="sm" onclick={() => void model.retry()}>Retry</Button>
      </div>{/if}
    {#if discovery.notice && model.selection && discovery.hasKey && !discovery.loading && !discovery.error}
      <EmptyState
        title="No videos found."
        description="Try another search or choose a different topic."
      >
        {#snippet icon()}<Search size={32} aria-hidden="true" />{/snippet}
      </EmptyState>
    {/if}
    <div class="grid-region">
      {#if discovery.loading}<LoadingIndicator />{/if}
      <VideoGrid videos={discovery.videos} from="explore" />
    </div>
    {#if discovery.hasMore}<div class="load-more">
        <Button variant="outline" disabled={busy} onclick={() => void model.more()}>
          {discovery.loadingMore ? "Loading…" : "Load more"}
        </Button>
      </div>{/if}
  </section>
</div>

<SubscriptionsDialog bind:open={subscriptionsOpen} {model} />

<style>
  .toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    justify-content: space-between;
    margin: 4px 0 14px;
    flex-wrap: wrap;
  }
  .search {
    display: flex;
    gap: 8px;
    flex: 1;
    min-width: 240px;
    max-width: 560px;
  }
  .search-field {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .search-field > :global(svg) {
    position: absolute;
    left: 12px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--muted-foreground);
    pointer-events: none;
    z-index: 1;
  }
  .search-field :global(input) {
    padding-left: 36px;
    border-radius: 12px;
    background: var(--card);
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .topics {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }
  :global(.topic[aria-pressed="true"]) {
    background: var(--chip);
    border-color: transparent;
    box-shadow: none;
  }
  .status {
    font-size: 14px;
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }
  .grid-region {
    position: relative;
  }
  .loading .grid-region {
    min-height: 64px;
  }
  .load-more {
    display: flex;
    justify-content: center;
    padding: 24px 0;
  }
  @media (max-width: 600px) {
    .search {
      max-width: none;
    }
    .actions {
      width: 100%;
    }
  }
</style>
