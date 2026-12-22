<script lang="ts">
  import { tokenizeText } from "$lib/nlp/tokenization";
  import { normalizeDisplayText } from "$lib/text";
  import { wordHighlights } from "$lib/vocabulary/highlights.svelte";
  import { tokenBlocks, type TokenBlock } from "./tokens";

  let {
    text,
    start,
    root,
    selectedStart,
    onToken,
  }: {
    text: string;
    start: number;
    root: HTMLElement | undefined;
    selectedStart: number | undefined;
    onToken: (token: TokenBlock) => void;
  } = $props();
  let element = $state<HTMLSpanElement>();
  let blocks = $state<TokenBlock[]>();
  let error = $state("");
  let loading = $state(false);
  let visible = $state(false);
  let request = 0;
  async function analyze(currentText = text) {
    const generation = ++request;
    loading = true;
    error = "";
    try {
      const tokens = await tokenizeText(currentText);
      if (generation === request) blocks = tokenBlocks(currentText, tokens);
    } catch (cause) {
      if (generation === request) error = String(cause);
    } finally {
      if (generation === request) loading = false;
    }
  }
  $effect(() => {
    if (!element || !root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          visible = true;
        }
      },
      { root, rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  });
  $effect(() => {
    // Text can change in place when a subtitle track is replaced.
    const currentText = text;
    if (!visible) return;
    blocks = undefined;
    error = "";
    void analyze(currentText);
    return () => {
      request++;
    };
  });
</script>

<span bind:this={element}>
  {#if blocks}{#each blocks as block (block.start)}{#if block.morphemes.length}<span
          role="button"
          tabindex="0"
          class="cursor-pointer text-inherit decoration-2 hover:text-primary hover:underline hover:decoration-dotted hover:underline-offset-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring aria-pressed:text-primary aria-pressed:underline aria-pressed:decoration-dotted aria-pressed:underline-offset-4"
          data-testid={`token-${start + block.start}`}
          data-highlight={wordHighlights.tier(block.text, block.morphemes) ?? undefined}
          aria-label={`Analyze ${block.text}`}
          aria-pressed={selectedStart === start + block.start}
          onclick={() => onToken({ ...block, start: start + block.start, end: start + block.end })}
          onkeydown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onToken({ ...block, start: start + block.start, end: start + block.end });
            }
          }}
        >
          {normalizeDisplayText(block.text)}
        </span>{:else}{normalizeDisplayText(block.text)}{/if}{/each}{:else}{normalizeDisplayText(
      text,
    )}{/if}{#if error}<span class="type-body text-destructive" role="alert">
      {error}
      <button
        type="button"
        class="type-body font-medium text-destructive underline"
        disabled={loading}
        onclick={() => void analyze()}
      >
        Retry token analysis
      </button>
    </span>{/if}
</span>

<style>
  span[data-highlight="learning"]:not(:hover):not([aria-pressed="true"]) {
    color: var(--highlight-saved);
  }
  span[data-highlight="known"]:not(:hover):not([aria-pressed="true"]) {
    color: var(--highlight-known);
  }
</style>
