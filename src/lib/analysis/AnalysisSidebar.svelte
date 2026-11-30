<script lang="ts">
  import { onDestroy } from "svelte";
  import { fly } from "svelte/transition";
  import AnalysisPanel from "$lib/reader/AnalysisPanel.svelte";
  import type { Analysis } from "$lib/reader/analysis";
  import type { WordSource } from "./state.svelte";

  let {
    analysis,
    source,
    onClose,
    testId,
    fullHeight = false,
  }: {
    analysis: Analysis | null;
    source: WordSource;
    onClose: () => void;
    testId: string;
    fullHeight?: boolean;
  } = $props();
  let retained = $state<Analysis | null>(null);
  let release: ReturnType<typeof setTimeout>;
  $effect(() => {
    clearTimeout(release);
    if (analysis) retained = analysis;
    else release = setTimeout(() => (retained = null), 30_000);
    return () => clearTimeout(release);
  });
  onDestroy(() => clearTimeout(release));
  const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200;
</script>

{#if retained}<aside
    class="analysis-sidebar"
    in:fly={{ x: 500, duration, opacity: 1 }}
    class:full-height={fullHeight}
    data-testid={analysis ? testId : undefined}
    class:closed={!analysis}
    inert={!analysis}
    aria-hidden={!analysis}
  >
    <AnalysisPanel analysis={retained} {source} {onClose} docked active={!!analysis} />
  </aside>{/if}

<style>
  @media (prefers-reduced-motion: reduce) {
    .analysis-sidebar {
      transition: none;
    }
  }
  .closed {
    transform: translateX(100%);
    visibility: hidden;
    pointer-events: none;
  }
  .full-height {
    top: 0 !important;
    height: var(--app-height) !important;
  }
  .analysis-sidebar {
    transition:
      transform 200ms ease,
      visibility 200ms;
    position: fixed;
    z-index: 20;
    top: 3.5rem;
    right: 0;
    width: min(500px, 100%);
    height: calc(var(--app-height) - 3.5rem);
  }
</style>
