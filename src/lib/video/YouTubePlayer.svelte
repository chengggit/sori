<script lang="ts">
  import { onMount } from "svelte";
  import { trackPlayback } from "$lib/dashboard/playback";
  import type { PlaybackEvents } from "./playback";
  let {
    id,
    title,
    start,
    events,
  }: { id: string; title: string; start: number; events: PlaybackEvents } = $props();
  let frame: HTMLIFrameElement;
  // YouTube's IFrame API validates this against the host page's real origin.
  // Packaged pages use file://, which has no valid origin to advertise.
  const originParam = window.location.protocol.startsWith("http")
    ? `&origin=${encodeURIComponent(window.location.origin)}`
    : "";
  onMount(() => {
    const tracker = trackPlayback(frame, {
      ...events,
      onControls: (controls) => {
        events.onControls(controls);
        if (controls && start > 0) controls.seek(start);
      },
    });
    return () => tracker.destroy();
  });
</script>

<iframe
  bind:this={frame}
  src={`https://www.youtube.com/embed/${id}?enablejsapi=1&fs=0${originParam}`}
  {title}
  allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
  referrerpolicy="strict-origin-when-cross-origin"
  data-testid="youtube-player"
  draggable="false"
></iframe>

<style>
  iframe {
    user-select: none;
    -webkit-user-select: none;
    width: 100%;
    height: 100%;
    border: 0;
  }
</style>
