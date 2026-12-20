<script lang="ts">
  import VideoStats from "./VideoStats.svelte";
  import type { VideoDisplayDetails } from "./commands";
  import MediaChannel from "./MediaChannel.svelte";
  import MediaTitle from "$lib/components/media/MediaTitle.svelte";
  import { Film } from "@lucide/svelte";
  import MediaHover from "$lib/components/media/MediaHover.svelte";
  import { formatTime } from "$lib/video/time";
  import type { YouTubeVideo } from "./commands";
  let { video, from }: { video: YouTubeVideo; from?: "explore" } = $props();
  let displayDetails = $state<VideoDisplayDetails | null>(null);
  // Feed results already carry stats; show them without waiting for a watch page.
  const feedDetails = $derived<VideoDisplayDetails>({
    viewCount: video.viewCount ?? null,
    publishedAt: video.publishedAt ?? null,
  });
  const stats = $derived(
    displayDetails?.viewCount != null || displayDetails?.publishedAt ? displayDetails : feedDetails,
  );
  const duration = $derived(
    video.durationSeconds != null && Number.isFinite(video.durationSeconds)
      ? formatTime(video.durationSeconds)
      : "",
  );
  let failed = $state(false);
  let artwork = $state(0);
  const thumbnails = $derived([
    video.thumbnail,
    `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/mqdefault.jpg`,
  ]);
  $effect(() => {
    // Re-read video identity so a changed card resets artwork and fallback state.
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    video.thumbnail;
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    video.id;
    artwork = 0;
    failed = false;
  });
  function fallback() {
    if (artwork < thumbnails.length - 1) artwork++;
    else failed = true;
  }
</script>

<a
  data-media-focus
  class="video-card"
  href={`#/watch?v=${encodeURIComponent(video.id)}${from ? `&from=${from}` : ""}`}
>
  <div class="video-thumbnail">
    <MediaHover>
      {#if !failed}<img
          src={thumbnails[artwork]}
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          onerror={fallback}
          onload={(event) => {
            if (
              event.currentTarget instanceof HTMLImageElement &&
              event.currentTarget.naturalWidth <= 120 &&
              artwork < thumbnails.length - 1
            )
              fallback();
          }}
        />{:else}<Film size={30} aria-hidden="true" />{/if}
    </MediaHover>
    {#if duration}<span class="duration-badge type-micro" data-testid="video-duration">
        {duration}
      </span>{/if}
  </div>
  <div class="mt-3 flex items-start gap-3">
    <MediaChannel
      title={video.channel}
      videoId={video.id}
      avatarUrl={video.channelThumbnail}
      hasMetadata={!!video.channelThumbnail && video.viewCount != null && !!video.publishedAt}
      size={38}
      avatarOnly
      onDetails={(value: VideoDisplayDetails | null) => (displayDetails = value)}
    />
    <div class="min-w-0 flex-1">
      <h3
        class="line-clamp-2 font-[family-name:var(--font-mixed)] type-media-title"
        title={video.title}
        lang="ko"
      >
        <MediaTitle text={video.title} />
      </h3>
      <div class="mt-1 flex flex-wrap items-center gap-x-2">
        <span class="type-meta">{video.channel.normalize("NFC")}</span>
        <VideoStats details={stats} />
      </div>
    </div>
  </div>
</a>

<style>
  .video-card {
    display: block;
    min-width: 0;
  }
  .video-thumbnail {
    aspect-ratio: 16/9;
    position: relative;
    overflow: hidden;
    background: var(--chip);
    border-radius: 12px;
    user-select: none;
  }
  .duration-badge {
    position: absolute;
    right: 8px;
    bottom: 8px;
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    background: #000b;
    color: #fff;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
</style>
