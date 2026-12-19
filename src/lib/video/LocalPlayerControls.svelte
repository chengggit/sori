<script lang="ts">
  import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from "@lucide/svelte";
  import CaptionMenu from "./CaptionMenu.svelte";
  import type { WatchSession } from "./session.svelte";
  import { formatTime } from "./time";

  let {
    session,
    visible,
    ready,
    playing,
    seconds,
    duration,
    volume = $bindable(1),
    muted = $bindable(false),
    fullscreen,
    open = $bindable(false),
    captionsVisible = $bindable(true),
    onTogglePlay,
    onSeek,
    onVolumeChange,
    onToggleFullscreen,
  }: {
    session: WatchSession;
    visible: boolean;
    ready: boolean;
    playing: boolean;
    seconds: number;
    duration: number;
    volume?: number;
    muted?: boolean;
    fullscreen: boolean;
    open?: boolean;
    captionsVisible?: boolean;
    onTogglePlay: () => void;
    onSeek: (seconds: number) => void;
    onVolumeChange: () => void;
    onToggleFullscreen: () => void;
  } = $props();
</script>

<div class="controls" class:visible inert={!visible}>
  <input
    class="timeline"
    style:--range-progress={`${duration ? Math.max(0, Math.min(100, (seconds / duration) * 100)) : 0}%`}
    type="range"
    min="0"
    max={duration || 1}
    step="0.1"
    value={seconds}
    aria-label="Playback position"
    disabled={!ready}
    oninput={(event) => onSeek(Number(event.currentTarget.value))}
  />
  <div class="control-row">
    <button
      type="button"
      class="player-button"
      aria-label={playing ? "Pause" : "Play"}
      disabled={!ready}
      onclick={onTogglePlay}
    >
      {#if playing}<Pause size={16} />{:else}<Play size={16} />{/if}
    </button>
    <span class="clock type-meta" data-testid="watch-clock">
      {formatTime(seconds)} / {formatTime(duration)}
    </span>
    <button
      type="button"
      class="player-button ml-auto"
      aria-label={muted ? "Unmute" : "Mute"}
      onclick={() => {
        muted = !muted;
        onVolumeChange();
      }}
    >
      {#if muted}<VolumeX size={16} />{:else}<Volume2 size={16} />{/if}
    </button>
    <input
      class="volume"
      style:--range-progress={`${muted ? 0 : volume * 100}%`}
      type="range"
      min="0"
      max="1"
      step="0.01"
      value={muted ? 0 : volume}
      aria-label="Volume"
      oninput={(event) => {
        volume = Number(event.currentTarget.value);
        muted = volume === 0;
        onVolumeChange();
      }}
    />
    <CaptionMenu {session} youtube={false} bind:open bind:captionsVisible />
    <button
      type="button"
      class="player-button"
      aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
      onclick={onToggleFullscreen}
    >
      {#if fullscreen}<Minimize size={16} />{:else}<Maximize size={16} />{/if}
    </button>
  </div>
</div>

<style>
  .controls {
    position: absolute;
    bottom: 0;
    left: 8px;
    right: 8px;
    padding: 8px 12px 10px;
    background: linear-gradient(transparent, #000d);
    border-radius: 12px 12px 0 0;
    color: white;
    opacity: 0;
    transition: opacity 180ms;
    pointer-events: none;
  }
  .controls.visible {
    opacity: 1;
    pointer-events: auto;
  }
  .control-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .timeline {
    width: 100%;
    height: 14px;
    display: block;
    margin-bottom: 4px;
  }
  .volume {
    width: 90px;
    height: 14px;
  }
  input[type="range"] {
    appearance: none;
    background: transparent;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
  input[type="range"]::-webkit-slider-runnable-track {
    height: 4px;
    border: 0;
    border-radius: 999px;
    background: linear-gradient(to right, white var(--range-progress), #ffffff40 var(--range-progress));
  }
  input[type="range"]::-webkit-slider-thumb {
    appearance: none;
    width: 10px;
    height: 10px;
    margin-top: -4px;
    border: 0;
    border-radius: 50%;
    background: white;
  }
  input[type="range"]::-moz-range-track {
    height: 4px;
    border: 0;
    border-radius: 999px;
    background: linear-gradient(to right, white var(--range-progress), #ffffff40 var(--range-progress));
  }
  input[type="range"]::-moz-range-thumb {
    width: 10px;
    height: 10px;
    border: 0;
    border-radius: 50%;
    background: white;
  }
  .clock {
    color: inherit;
    font-variant-numeric: tabular-nums;
  }
  :global(.player-button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    border-radius: 10px;
    background: transparent;
    color: white;
    border: 0;
  }
  :global(.player-button:hover) {
    background: #ffffff40;
  }
  :global(.player-button:disabled) {
    opacity: 0.5;
  }
  @media (max-width: 600px) {
    .volume {
      width: 60px;
    }
    .control-row {
      gap: 4px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .controls {
      transition: none;
    }
  }
</style>
