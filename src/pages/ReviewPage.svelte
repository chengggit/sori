<script lang="ts">
  import { onMount } from "svelte";
  import { platform } from "../platform";
  import VocabularyPage from "./VocabularyPage.svelte";
  import DecksView from "$lib/review/DecksView.svelte";
  import ReviewSession from "$lib/review/ReviewSession.svelte";
  import { ReviewOverviewModel } from "$lib/review/overview.svelte";
  import { normalizeDisplayText } from "$lib/text";

  let {
    tab,
    sessionActive,
    deckKey,
    onCount,
    onBrowse,
    onStudy,
    onBack,
  }: {
    tab: "decks" | "browse";
    sessionActive: boolean;
    deckKey: string | null;
    onCount: (count: number | null) => void;
    onBrowse: () => void;
    onStudy: (deckKey: string | null, deckName: string) => void;
    onBack: () => void;
  } = $props();

  const overview = new ReviewOverviewModel();
  let active = true;
  async function load() {
    const data = await overview.load();
    if (!active) return;
    if (data) onCount(data.savedWords);
    else if (!overview.overview) onCount(null);
  }
  onMount(() => {
    onCount(null);
    void load();
    const unsubscribe = platform.onEvent("library-changed", () => void load());
    return () => {
      active = false;
      overview.dispose();
      unsubscribe();
    };
  });
  const deckName = $derived(
    deckKey === null
      ? "All Saved Words"
      : normalizeDisplayText(
          overview.overview?.decks.find((deck) => deck.key === deckKey)?.name ?? "Review session",
        ),
  );
</script>

<div id="review-panel" role="tabpanel" aria-labelledby={`review-tab-${tab}`} class="review-panel">
  {#if tab === "browse"}
    <VocabularyPage />
  {:else if sessionActive}
    {#key deckKey}<ReviewSession {deckKey} {deckName} {onBack} {onBrowse} />{/key}
  {:else}
    <DecksView model={overview} {onStudy} {onBrowse} onRefresh={() => void load()} />
  {/if}
</div>

<style>
  .review-panel {
    width: 100%;
  }
</style>
