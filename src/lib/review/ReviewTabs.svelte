<script lang="ts">
  import { tick } from "svelte";

  let {
    tab,
    count = null,
    onSelect,
  }: {
    tab: "decks" | "browse";
    count?: number | null;
    onSelect: (tab: "decks" | "browse") => void;
  } = $props();

  function onKeydown(event: KeyboardEvent, current: "decks" | "browse") {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = current === "decks" ? "browse" : "decks";
    onSelect(next);
    void tick().then(() => document.getElementById(`review-tab-${next}`)?.focus());
  }
</script>

<div class="review-tabs" role="tablist" aria-label="Review views">
  <button
    type="button"
    role="tab"
    id="review-tab-decks"
    aria-selected={tab === "decks"}
    aria-controls="review-panel"
    tabindex={tab === "decks" ? 0 : -1}
    data-testid="review-tab-decks"
    onclick={() => onSelect("decks")}
    onkeydown={(event) => onKeydown(event, "decks")}
  >
    Decks
  </button>
  <button
    type="button"
    role="tab"
    id="review-tab-browse"
    aria-selected={tab === "browse"}
    aria-controls="review-panel"
    tabindex={tab === "browse" ? 0 : -1}
    data-testid="review-tab-browse"
    onclick={() => onSelect("browse")}
    onkeydown={(event) => onKeydown(event, "browse")}
  >
    Browse{#if count !== null}<span class="count">({count})</span>{/if}
  </button>
</div>

<style>
  .review-tabs {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 8px;
    padding: 4px;
    border-radius: 12px;
    background: var(--secondary);
  }
  button {
    height: 32px;
    padding: 0 12px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--muted-foreground);
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }
  button:hover {
    color: var(--foreground);
  }
  button[aria-selected="true"] {
    background: var(--card);
    color: var(--foreground);
  }
  .count {
    margin-left: 4px;
    color: var(--muted-foreground);
    font-weight: 400;
  }
</style>
