<script lang="ts">
  import VideoStats from "./VideoStats.svelte";
  import type { VideoDisplayDetails } from "./commands";
  let displayDetails = $state<VideoDisplayDetails | null>(null);
  import MediaChannel from "./MediaChannel.svelte";
  import MediaTitle from "$lib/components/media/MediaTitle.svelte";
  import { Film } from "@lucide/svelte";
  import MediaHover from "$lib/components/media/MediaHover.svelte";
  import type { YouTubeVideo } from "./commands";
  let { video, from }: { video: YouTubeVideo; from?: "explore" } = $props();
  let failed = $state(false);
</script>

<a
  data-media-focus
  class="video-card"
  href={`#/watch?v=${encodeURIComponent(video.id)}${from ? `&from=${from}` : ""}`}
>
  <div class="video-thumbnail">
    <MediaHover>
      {#if !failed}<img
          src={video.thumbnail}
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          onerror={() => (failed = true)}
        />{:else}<Film size={30} aria-hidden="true" />{/if}
    </MediaHover>
  </div>
  <div class="mt-3 flex items-start gap-2.5">
    <MediaChannel
      title={video.channel}
      videoId={video.id}
      size={38}
      avatarOnly
      onDetails={(value) => (displayDetails = value)}
    />
    <div class="min-w-0 flex-1">
      <h3 class="line-clamp-2 text-sm font-medium" title={video.title} lang="ko">
        <MediaTitle text={video.title} />
      </h3>
      <div class="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>{video.channel.normalize("NFC")}</span>
        <VideoStats details={displayDetails} />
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
  }
</style>
