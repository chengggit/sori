<script lang="ts">
  import { fly } from "svelte/transition";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
</script>

<div
  class="loading-indicator"
  role="status"
  data-testid="video-loading"
  transition:fly={{ y: -8, duration: reduced ? 0 : 180 }}
>
  <span class="spinner" aria-hidden="true"></span>
  <span class="sr-only type-body-lg">Loading videos…</span>
</div>

<style>
  .loading-indicator {
    position: absolute;
    top: 8px;
    left: calc(50% - 20px);
    z-index: 10;
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--card);
    color: var(--dashboard-accent);
    box-shadow: 0 3px 14px #0003;
    pointer-events: none;
  }
  .spinner {
    width: 26px;
    height: 26px;
    border: 3px solid color-mix(in oklch, currentColor 25%, transparent);
    border-top-color: currentColor;
    border-radius: 50%;
    animation: spin 700ms linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 1.6s;
    }
  }
</style>
