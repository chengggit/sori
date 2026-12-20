<script lang="ts">
  import { Film } from "@lucide/svelte";
  import ChannelAvatar from "./ChannelAvatar.svelte";
  import { videoDetails } from "./profile-cache";
  import type { VideoDisplayDetails } from "./commands";
  let {
    title,
    videoId,
    avatarUrl,
    hasMetadata = false,
    size = 22,
    avatarOnly = false,
    onDetails,
  }: {
    title: string;
    videoId?: string;
    avatarUrl?: string;
    hasMetadata?: boolean;
    size?: number;
    avatarOnly?: boolean;
    onDetails?: (details: VideoDisplayDetails | null) => void;
  } = $props();
  let host: HTMLSpanElement | null = $state(null);
  let url = $state("");
  $effect(() => {
    const id = videoId;
    const element = host;
    // Feed results carry the uploader avatar directly, so show it immediately;
    // the details request is only needed for secondary stats.
    url = avatarUrl ?? "";
    onDetails?.(null);
    // Discovery results already carry avatar and stats; do not spend a
    // watch-page request per card when there is nothing left to learn.
    if (!id || !element || hasMetadata) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void videoDetails(id).then((value) => {
          if (active) {
            // Keep the feed avatar: optional details must never clear an icon
            // we already have (e.g. when the watch-page lookup has no artwork).
            url = avatarUrl || value?.channelThumbnail || "";
            onDetails?.(value);
          }
        });
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  });
</script>

<span bind:this={host} class="media-channel" class:avatar-only={avatarOnly} data-testid="media-channel">
  {#if videoId}<ChannelAvatar {title} {url} {size} />
  {:else}<span
      style:width={`${size}px`}
      style:height={`${size}px`}
      class="local-icon"
      aria-hidden="true"
    >
      <Film size={Math.round(size * 0.55)} />
    </span>{/if}
  {#if !avatarOnly}<span class="truncate font-[family-name:var(--font-mixed)] type-body-lg">
      {title.normalize("NFC")}
    </span>{/if}
</span>

<style>
  .media-channel {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .avatar-only {
    flex-shrink: 0;
  }
  .local-icon {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--chip);
    color: var(--muted-foreground);
  }
</style>
