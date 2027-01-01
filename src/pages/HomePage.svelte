<script lang="ts">
  import MediaTitle from "$lib/components/media/MediaTitle.svelte";
  import { onMount, untrack } from "svelte";
  import MediaHover from "$lib/components/media/MediaHover.svelte";
  import LoadingIndicator from "$lib/youtube/LoadingIndicator.svelte";
  import {
    ArrowDownWideNarrow,
    ArrowRight,
    Film,
    Link,
    RefreshCw,
    Search,
    Shuffle,
    Users,
  } from "@lucide/svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import { Button } from "$lib/components/ui/button";
  import DiscoveryResults from "$lib/home/DiscoveryResults.svelte";
  import SubscriptionsDialog from "$lib/youtube/SubscriptionsDialog.svelte";
  import { Subscriptions } from "$lib/youtube/subscriptions.svelte";
  import VideoLinkDialog from "$lib/youtube/VideoLinkDialog.svelte";
  import { loadLibraryState } from "$lib/library/commands";
  import { loadVideoThumbnail, managedThumbnailUrl } from "$lib/library/thumbnails";
  import type { Discovery } from "$lib/home/discovery.svelte";
  import { formatTime, recentVideo, watchLink, type ResumeEntry } from "$lib/home/resume";
  import { displayTitle, normalizeDisplayText } from "$lib/text";
  import { youtubeThumbnail } from "$lib/youtube/artwork";

  let { discovery }: { discovery: Discovery } = $props();
  const subscriptions = new Subscriptions(untrack(() => discovery));
  let subscriptionsOpen = $state(false);
  let recent = $state<ResumeEntry>();
  let libraryError = $state("");
  let linkOpen = $state(false);
  let thumbnailFailed = $state(false);
  let active = true;
  const progress = $derived(
    recent?.duration ? Math.min(100, Math.max(0, (recent.seconds / recent.duration) * 100)) : 0,
  );
  const feedOrderLabel = $derived(discovery.feedOrder === "shuffle" ? "Shuffle" : "Newest");
  const nextFeedOrderLabel = $derived(discovery.feedOrder === "shuffle" ? "Newest" : "Shuffle");
  const thumbnail = $derived(
    recent?.youtubeId
      ? youtubeThumbnail(recent.youtubeId, "mqdefault")
      : managedThumbnailUrl(recent?.thumbnailUrl, "video"),
  );

  onMount(() => {
    if (discovery.notice && !discovery.loading) void discovery.refresh();
    async function refresh() {
      const reply = await loadLibraryState();
      if (!active) return;
      libraryError = reply.error || reply.data?.error || "";
      recent = recentVideo(reply.data?.videos ?? [], reply.data?.youtubeHistory ?? []);
      thumbnailFailed = false;
      if (recent?.id) {
        const id = recent.id;
        const metadata = await loadVideoThumbnail(id);
        if (active && metadata && recent?.id === id) recent = metadata;
      }
    }
    void refresh();
    // Only refresh on returning to Home; thumbnail reads do not trigger mutations.
    return () => {
      active = false;
      subscriptions.dispose();
    };
  });
</script>

{#if libraryError}<p role="alert" class="mb-3 type-body text-destructive">{libraryError}</p>{/if}
{#if recent}
  <section class="resume-hero" aria-labelledby="continue-heading">
    <h2 id="continue-heading" class="mb-4 type-eyebrow text-foreground">CONTINUE WATCHING</h2>
    <a
      class="resume-card"
      data-testid="resume-card"
      data-media-focus
      href={watchLink(recent)}
      aria-label={recent.seconds > 0 ? "Resume" : "Watch again"}
      aria-describedby="resume-title"
      draggable={false}
    >
      <div class="resume-thumbnail">
        <MediaHover>
          {#if thumbnail && !thumbnailFailed}<img
              src={thumbnail}
              alt=""
              onerror={() => (thumbnailFailed = true)}
            />{:else}<Film size={32} aria-hidden="true" />{/if}
        </MediaHover>
      </div>
      <div class="min-w-0 flex-1 py-3">
        <div class="min-w-0">
          <div class="resume-title-row">
            <h3
              id="resume-title"
              class="min-w-0 truncate font-[family-name:var(--font-mixed)] type-content-card-title"
            >
              <MediaTitle text={recent.youtubeId ? recent.title : displayTitle(recent.title)} />
            </h3>
            <span class="resume-cue type-meta" aria-hidden="true">
              {recent.seconds > 0 ? "Resume" : "Watch again"}<ArrowRight size={14} />
            </span>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-x-2">
            <span class="type-meta">
              {recent.youtubeId ? normalizeDisplayText(recent.channel || "YouTube") : "Local video"}
            </span>
          </div>
        </div>
        {#if recent.duration > 0}
          <div class="resume-progress-row">
            <progress class="resume-progress" value={progress} max="100" aria-label="Playback progress">
              {Math.round(progress)}%
            </progress>
          </div>
        {/if}
        <div class="mt-1 flex justify-between gap-3">
          <span class="type-meta">
            {formatTime(recent.seconds)}{recent.duration > 0
              ? ` / ${formatTime(recent.duration)}`
              : " watched"}
          </span>
          {#if recent.duration > 0}
            <span class="shrink-0 type-meta whitespace-nowrap" data-testid="resume-remaining">
              {formatTime(Math.max(0, recent.duration - recent.seconds))} left
            </span>{/if}
        </div>
      </div>
    </a>
  </section>
{/if}

<section
  class:mt-6={!!recent}
  aria-labelledby="discover-heading"
  aria-busy={discovery.loading || discovery.loadingMore}
>
  <div class="mb-5 flex flex-wrap items-end justify-between gap-4">
    <div>
      <p class="mb-1 type-eyebrow">DISCOVER</p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="discover-heading" class="type-content-heading">
          {discovery.query ? `Results for “${discovery.query}”` : "Videos on YouTube"}
        </h2>
        {#if !discovery.query}<Button
            variant="ghost"
            size="sm"
            type="button"
            data-testid="feed-order"
            class="h-7 px-2 text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent"
            aria-label={`Feed order: ${feedOrderLabel}. Switch to ${nextFeedOrderLabel}.`}
            title={`Switch to ${nextFeedOrderLabel.toLowerCase()} order`}
            onclick={() =>
              discovery.setFeedOrder(discovery.feedOrder === "shuffle" ? "newest" : "shuffle")}
          >
            {#if discovery.feedOrder === "shuffle"}<Shuffle size={14} />{:else}<ArrowDownWideNarrow
                size={14}
              />{/if}
            {feedOrderLabel}
          </Button>{/if}
      </div>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        onclick={() => {
          linkOpen = true;
        }}
      >
        <Link size={16} />Paste YouTube link
      </Button>
      <Button variant="outline" size="sm" onclick={() => (subscriptionsOpen = true)}>
        <Users size={16} />Subscriptions{#if discovery.channels.length}<span
            class="text-muted-foreground"
          >
            {discovery.channels.length}
          </span>{/if}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={discovery.loading || discovery.loadingMore}
        onclick={() => discovery.refresh()}
      >
        <RefreshCw size={16} />Refresh
      </Button>
    </div>
  </div>
  {#if discovery.partialError && discovery.videos.length}<div
      class="mb-4 flex flex-wrap items-center gap-3"
      data-testid="feed-partial-notice"
    >
      <p role="status" class="type-body text-muted-foreground">{discovery.partialError}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={discovery.loading || discovery.loadingMore}
        onclick={() => discovery.refresh()}
      >
        Retry
      </Button>
    </div>{/if}
  {#if discovery.error && !discovery.videos.length}<div class="mb-4 flex flex-wrap items-center gap-3">
      <p role="alert" class="type-body text-destructive">{discovery.error}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={discovery.loading || discovery.loadingMore}
        onclick={() => discovery.refresh()}
      >
        Retry
      </Button>
    </div>{/if}
  {#if discovery.notice && !discovery.loading && !discovery.error}
    {#if !discovery.query && !discovery.channels.length}
      <EmptyState
        title="No subscriptions yet"
        description="Subscribe to YouTube channels to see their videos here."
      >
        {#snippet icon()}<Users size={32} aria-hidden="true" />{/snippet}
      </EmptyState>
    {:else}
      <EmptyState
        title="No videos found"
        description="Try another search or check back for new videos."
      >
        {#snippet icon()}<Search size={32} aria-hidden="true" />{/snippet}
      </EmptyState>
    {/if}
  {/if}
  <div class="video-results" class:loading={discovery.loading}>
    {#if discovery.loading}<LoadingIndicator />{/if}
    <DiscoveryResults {discovery} excludeId={recent?.youtubeId} />
  </div>
</section>

<VideoLinkDialog bind:open={linkOpen} />
<SubscriptionsDialog
  bind:open={subscriptionsOpen}
  model={subscriptions}
  onClose={() => {
    if (discovery.channels.length && discovery.notice) void discovery.refresh();
  }}
/>

<style>
  .resume-hero {
    padding: 20px;
    padding-bottom: 32px;
    border: 1px solid var(--chip);
    border-radius: 20px;
    background: var(--hero);
  }
  .resume-card {
    display: flex;
    align-items: center;
    gap: 20px;
    padding-right: 20px;
    background: color-mix(in oklch, var(--card) 75%, transparent);
    border-radius: 12px;
    -webkit-user-drag: none;
  }
  .resume-card img {
    -webkit-user-drag: none;
  }
  .resume-card:hover,
  .resume-card:focus-visible {
    background: color-mix(in oklch, var(--card) 90%, transparent);
  }
  .resume-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .resume-cue {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .resume-thumbnail {
    width: 224px;
    aspect-ratio: 16 / 9;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    position: relative;
    color: var(--dashboard-accent);
    background: var(--chip);
    border-radius: 12px;
    overflow: hidden;
  }
  .video-results {
    position: relative;
  }
  .video-results.loading {
    min-height: 64px;
  }
  .resume-progress-row {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 12px;
  }
  .resume-progress {
    display: block;
    appearance: none;
    border: none;
    width: 100%;
    flex: 1;
    min-width: 0;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--chip);
  }
  .resume-progress::-webkit-progress-bar {
    background: var(--chip);
  }
  .resume-progress::-webkit-progress-value {
    background: var(--dashboard-progress);
    border-radius: 999px;
  }
  @media (max-width: 600px) {
    .resume-hero {
      padding: 16px;
      padding-bottom: 28px;
    }
    .resume-card {
      flex-wrap: wrap;
      gap: 12px;
      padding: 12px;
    }
    .resume-thumbnail {
      width: 100%;
    }
  }
</style>
