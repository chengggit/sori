<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import { fly } from "svelte/transition";
  import { Button } from "$lib/components/ui/button";
  import TokenPassage from "$lib/reader/TokenPassage.svelte";
  import type { TokenBlock } from "$lib/reader/tokens";
  import { sentenceContext } from "$lib/text";
  import type { SubtitleCue } from "./subtitles";
  import { formatTime } from "./time";
  import { ui } from "$lib/ui-state.svelte";
  let {
    cues,
    seconds,
    onSeek,
    onAnalyze,
  }: {
    cues: SubtitleCue[];
    seconds: number;
    onSeek: (seconds: number) => void;
    onAnalyze: (block: TokenBlock, context: string) => void;
  } = $props();
  let root = $state<HTMLDivElement>();
  let follow = $state(true);
  let resumeTimer: ReturnType<typeof setTimeout>;
  let scrollFrame = 0;
  let disposed = false;
  const current = $derived.by(() => {
    let index = -1;
    for (let i = 0; i < cues.length; i++) {
      if (cues[i].start <= seconds) index = i;
    }
    return index;
  });
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function pauseFollow() {
    cancelAnimationFrame(scrollFrame);
    follow = false;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => (follow = true), 5000);
  }
  function scrollToCurrent() {
    const index = current;
    void tick().then(() => {
      if (disposed || !follow || !root || index < 0) return;
      const node = root.querySelector<HTMLElement>(`[data-row="${index}"]`);
      if (!node) return;
      cancelAnimationFrame(scrollFrame);
      const element = root;
      const from = element.scrollTop;
      const to = Math.min(node.offsetTop, element.scrollHeight - element.clientHeight);
      if (reduced) {
        element.scrollTo({ top: to, behavior: "instant" });
        return;
      }
      const started = performance.now();
      // Use a 650 ms follow motion rather than the browser's short smooth scroll.
      function step(now: number) {
        const progress = Math.min(1, (now - started) / 650);
        const eased = progress * progress * (3 - 2 * progress);
        element.scrollTo({ top: from + (to - from) * eased, behavior: "instant" });
        if (progress < 1) scrollFrame = requestAnimationFrame(step);
      }
      scrollFrame = requestAnimationFrame(step);
    });
  }
  function resume() {
    clearTimeout(resumeTimer);
    follow = true;
    scrollToCurrent();
  }
  $effect(() => {
    if (follow && root) scrollToCurrent();
  });
  onDestroy(() => {
    disposed = true;
    clearTimeout(resumeTimer);
    cancelAnimationFrame(scrollFrame);
  });
</script>

<div class="transcript-body">
  {#if !follow}
    <div class="resume" transition:fly={{ y: -16, duration: reduced ? 0 : 200 }}>
      <Button variant="outline" size="sm" onclick={resume} data-testid="resume-follow">
        Resume follow
      </Button>
    </div>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (The scroll region needs keyboard focus for native scrolling.) -->
  <div
    bind:this={root}
    class="cues"
    data-testid="transcript"
    onwheel={pauseFollow}
    onpointerdown={pauseFollow}
    onkeydown={(event) => {
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
        pauseFollow();
    }}
    role="region"
    aria-label="Subtitle transcript"
    tabindex="0"
  >
    {#each cues as cue, index (index)}
      <!-- The timestamp button provides the keyboard equivalent of clicking row space. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div
        class="cue"
        class:active={index === current}
        data-row={index}
        data-cue={cue.start}
        onclick={(event) => {
          if (event.target instanceof Element && event.target.closest('button,[role="button"]')) return;
          onSeek(cue.start);
          resume();
        }}
      >
        <button
          class="timestamp"
          type="button"
          aria-label={`Seek to ${formatTime(cue.start)}`}
          data-testid={`cue-${cue.start}`}
          onclick={() => {
            resume();
            onSeek(cue.start);
          }}
        >
          {formatTime(cue.start)}
        </button>
        <div class="cue-text" lang="ko" style:line-height={`${ui.transcriptLineHeight}px`}>
          <TokenPassage
            text={cue.text}
            start={0}
            {root}
            selectedStart={undefined}
            onToken={(block: TokenBlock) =>
              onAnalyze(block, sentenceContext(cue.text, block.start, block.end))}
          />
        </div>
      </div>
    {/each}
    <div class="tail" aria-hidden="true"></div>
  </div>
</div>

<style>
  .transcript-body {
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .cues {
    position: relative;
    height: 100%;
    overflow: auto;
    padding: 0 24px;
    overflow-anchor: none;
  }
  .cue {
    display: flex;
    gap: 8px;
    border-radius: 10px;
    min-height: 48px;
    margin: 4px 0;
    position: relative;
    cursor: pointer;
  }
  .cue:hover {
    background: var(--neutral-hover);
  }
  .cue.active {
    background: var(--accent-soft);
  }
  .cue.active::before {
    content: "";
    position: absolute;
    left: 0;
    top: 10px;
    bottom: 10px;
    width: 4px;
    border-radius: 10px;
    background: var(--accent);
  }
  .timestamp {
    width: 78px;
    flex-shrink: 0;
    align-self: stretch;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 10px 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--muted-foreground);
    border-radius: 10px;
  }
  .cue-text {
    min-width: 0;
    padding: 10px 12px 10px 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--font-korean);
  }
  .tail {
    height: 100%;
  }
  .resume {
    position: absolute;
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2;
  }
</style>
