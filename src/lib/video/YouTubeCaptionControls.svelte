<script lang="ts">
  import { Maximize, Minimize } from "@lucide/svelte";
  import CaptionMenu from "./CaptionMenu.svelte";
  import type { WatchSession } from "./session.svelte";

  let {
    session,
    visible,
    fullscreen,
    open = $bindable(false),
    captionsVisible = $bindable(true),
    onToggleFullscreen,
  }: {
    session: WatchSession;
    visible: boolean;
    fullscreen: boolean;
    open?: boolean;
    captionsVisible?: boolean;
    onToggleFullscreen: () => void;
  } = $props();
</script>

<div class="youtube-caption-controls" class:visible inert={!visible}>
  <div class="youtube-caption-position">
    <CaptionMenu {session} youtube bind:open bind:captionsVisible />
  </div>
  <button
    type="button"
    class="youtube-captions-button youtube-fullscreen-button"
    aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
    onclick={onToggleFullscreen}
  >
    {#if fullscreen}<Minimize size={22} />{:else}<Maximize size={22} />{/if}
  </button>
</div>

<style>
  .youtube-caption-controls {
    position: absolute;
    inset: 0;
    z-index: 4;
    opacity: 0;
    pointer-events: none;
    transition: opacity 180ms ease;
  }
  .youtube-caption-controls.visible {
    opacity: 1;
  }
  .youtube-caption-controls.visible .youtube-caption-position,
  .youtube-caption-controls.visible .youtube-fullscreen-button {
    pointer-events: auto;
  }
  .youtube-caption-position {
    position: absolute;
    bottom: var(--watch-controls-offset);
    right: 62px;
  }
  .youtube-fullscreen-button {
    position: absolute;
    bottom: var(--watch-controls-offset);
    right: 16px;
  }
  :global(.youtube-captions-button) {
    display: grid;
    place-items: center;
    width: 40px;
    height: 36px;
    border-radius: 10px;
    background: #0009;
    color: white;
    border: 0;
    cursor: pointer;
    transition: background 150ms;
  }
  :global(.youtube-captions-button:hover),
  :global(.youtube-captions-button[data-state="open"]) {
    background: #000c;
  }
  @media (prefers-reduced-motion: reduce) {
    .youtube-caption-controls {
      transition: none;
    }
  }
</style>
