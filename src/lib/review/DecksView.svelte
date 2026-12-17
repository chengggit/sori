<script lang="ts">
  import {
    Bookmark,
    ChevronDown,
    CreditCard,
    EllipsisVertical,
    Folder,
    Pencil,
    Plus,
    Trash2,
  } from "@lucide/svelte";
  import { DropdownMenu } from "bits-ui";
  import { Button } from "$lib/components/ui/button";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import type { ReviewDeck } from "$lib/library/commands";
  import { normalizeDisplayText } from "$lib/text";
  import { describeFilter } from "./filter";
  import type { ReviewOverviewModel } from "./overview.svelte";
  import ReviewCreateDialogs from "./ReviewCreateDialogs.svelte";
  import ReviewDeleteDeckDialog from "./ReviewDeleteDeckDialog.svelte";

  let {
    model,
    onStudy,
    onBrowse,
    onRefresh,
  }: {
    model: ReviewOverviewModel;
    onStudy: (deckKey: string | null, deckName: string) => void;
    onBrowse: () => void;
    onRefresh: () => void;
  } = $props();

  const overview = $derived(model.overview);
  const allDeck = $derived<ReviewDeck | null>(
    overview
      ? {
          key: "",
          name: "All Saved Words",
          filter: { match: "all", conditions: [] },
          totalWords: overview.savedWords,
          newWords: overview.newWords,
          learningWords: overview.decks.reduce((sum, deck) => sum + deck.learningWords, 0),
          dueReviews: overview.dueReviews,
        }
      : null,
  );
  const deckCount = (count: number) => (count > 99 ? "99+" : String(count));
  let menuOpen = $state(false);
  let openingDialog = false;
  let cardOpen = $state(false);
  let deckOpen = $state(false);
  let editingDeck = $state<ReviewDeck | null>(null);
  let actionDeckKey = $state<string | null>(null);
  let deletingDeck = $state<ReviewDeck | null>(null);
  let deleteOpen = $state(false);

  function editDeck(deck: ReviewDeck) {
    editingDeck = deck;
    deckOpen = true;
  }

  function requestDelete(deck: ReviewDeck) {
    deletingDeck = deck;
    deleteOpen = true;
  }
</script>

<div class="decks-view" data-testid="review-decks-view">
  {#if model.loading && !overview}
    <p class="status" role="status" data-testid="review-decks-loading">Loading review decks…</p>
  {:else if model.error && !overview}
    <div class="load-error" role="alert">
      <p>{model.error}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={model.refreshing}
        data-testid="review-decks-retry"
        onclick={() => void model.load()}
      >
        Retry
      </Button>
    </div>
  {:else if overview}
    {#if model.error}<div class="load-error" role="alert">
        <p>{model.error}</p>
        <Button
          variant="outline"
          size="sm"
          disabled={model.refreshing}
          onclick={() => void model.load()}
        >
          Retry
        </Button>
      </div>{/if}
    <section class="queue-card" aria-labelledby="today-queue-heading">
      <div class="queue-copy">
        <h2 class="eyebrow" id="today-queue-heading">TODAY'S QUEUE</h2>
        <p class="queue-summary" data-testid="review-queue-summary">
          <span><strong data-testid="review-queue-due">{overview.dueReviews}</strong> due today</span>
          <span class="dot" aria-hidden="true">·</span>
          <span><strong data-testid="review-queue-new">{overview.newWords}</strong> new</span>
          <span class="dot" aria-hidden="true">·</span>
          <span class="saved">
            <strong data-testid="review-queue-saved">{overview.savedWords}</strong> saved
            {overview.savedWords === 1 ? "word" : "words"}
          </span>
        </p>
      </div>
      <Button
        data-testid="review-study-now"
        disabled={overview.due === 0}
        onclick={() => onStudy(null, "All Saved Words")}
      >
        Study Now
      </Button>
    </section>

    <section class="deck-section" aria-labelledby="decks-heading">
      <div class="deck-toolbar">
        <h2 id="decks-heading">Decks</h2>
        <DropdownMenu.Root bind:open={menuOpen}>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}<Button
                {...props}
                variant="outline"
                data-testid="review-new-menu"
              >
                <Plus size={16} aria-hidden="true" />New<ChevronDown size={16} aria-hidden="true" />
              </Button>{/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              onCloseAutoFocus={(event) => {
                if (openingDialog) {
                  event.preventDefault();
                  openingDialog = false;
                }
              }}
              class="z-50 min-w-44 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none"
            >
              <DropdownMenu.Item
                data-testid="new-card-item"
                class="new-menu-item"
                onSelect={() => {
                  openingDialog = true;
                  cardOpen = true;
                }}
              >
                <CreditCard size={16} aria-hidden="true" />New card
              </DropdownMenu.Item>
              <DropdownMenu.Item
                data-testid="new-deck-item"
                class="new-menu-item"
                onSelect={() => {
                  openingDialog = true;
                  editingDeck = null;
                  deckOpen = true;
                }}
              >
                <Folder size={16} aria-hidden="true" />New deck
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {#if overview.savedWords === 0 && overview.decks.length === 0}
        <EmptyState
          title="No saved words yet"
          description="Save a word from Reader or a video to start building decks."
        >
          {#snippet icon()}<Bookmark size={32} aria-hidden="true" />{/snippet}
          <Button data-testid="review-empty-browse" onclick={onBrowse}>Browse vocabulary</Button>
        </EmptyState>
      {:else if allDeck}
        <div class="deck-table">
          <div class="deck-head" aria-hidden="true">
            <span>Deck</span>
            <span>New</span>
            <span>Learn</span>
            <span>Due</span>
            <span></span>
          </div>
          <ul class="deck-list">
            {#each [allDeck, ...overview.decks] as deck, index (index === 0 ? "all" : deck.key)}
              <li>
                <div
                  class="deck-row"
                  data-testid={deck === allDeck ? "deck-all" : "deck-row"}
                  data-deck-key={deck.key}
                >
                  <button
                    type="button"
                    class="deck-open"
                    aria-label={`Study ${normalizeDisplayText(deck.name)}`}
                    onclick={() =>
                      onStudy(deck === allDeck ? null : deck.key, normalizeDisplayText(deck.name))}
                  >
                    <span class="deck-info">
                      <span class="deck-name">{normalizeDisplayText(deck.name)}</span>
                      <span class="deck-meta">
                        {#if deck === allDeck}Default{:else}
                          {normalizeDisplayText(
                            `${deck.totalWords} ${deck.totalWords === 1 ? "word" : "words"} · ${describeFilter(deck.filter)}`,
                          )}
                        {/if}
                      </span>
                    </span>
                    <span class="count" data-testid="deck-new">{deckCount(deck.newWords)}</span>
                    <span class="count" data-testid="deck-learn">{deckCount(deck.learningWords)}</span>
                    <span class="count" data-testid="deck-due">{deckCount(deck.dueReviews)}</span>
                  </button>
                  {#if deck !== allDeck}
                    <DropdownMenu.Root
                      bind:open={
                        () => actionDeckKey === deck.key,
                        (open) => {
                          actionDeckKey = open ? deck.key : null;
                        }
                      }
                    >
                      <DropdownMenu.Trigger>
                        {#snippet child({ props })}<Button
                            {...props}
                            variant="ghost"
                            size="icon-sm"
                            class="text-foreground"
                            data-testid="deck-actions"
                            aria-label={`Deck actions for ${normalizeDisplayText(deck.name)}`}
                          >
                            <EllipsisVertical size={16} />
                          </Button>{/snippet}
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          align="end"
                          sideOffset={8}
                          class="z-50 min-w-40 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none"
                        >
                          <DropdownMenu.Item
                            data-testid="edit-deck-item"
                            class="new-menu-item"
                            onSelect={() => editDeck(deck)}
                          >
                            <Pencil size={16} aria-hidden="true" />Edit deck
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            data-testid="delete-deck-item"
                            class="new-menu-item"
                            data-destructive="true"
                            onSelect={() => requestDelete(deck)}
                          >
                            <Trash2 size={16} aria-hidden="true" />Delete deck
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  {:else}
                    <span class="deck-action-placeholder" aria-hidden="true"></span>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </section>
    <ReviewCreateDialogs bind:cardOpen bind:deckOpen bind:editingDeck onChanged={onRefresh} />
    <ReviewDeleteDeckDialog bind:open={deleteOpen} deck={deletingDeck} onDeleted={onRefresh} />
  {/if}
</div>

<style>
  .decks-view {
    display: flex;
    flex-direction: column;
    gap: 24px;
    width: 100%;
  }
  .status {
    font-size: 14px;
    color: var(--muted-foreground);
  }
  .load-error {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 14px;
    color: var(--destructive);
  }
  .queue-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    padding: 16px 24px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--card);
  }
  .queue-copy {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .eyebrow {
    font-size: 12px;
    line-height: 16px;
    font-weight: 600;
    letter-spacing: 0.1em;
    color: var(--muted-foreground);
  }
  .queue-summary {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 14px;
    line-height: 20px;
    font-weight: 500;
    color: var(--foreground);
  }
  .queue-summary strong {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .dot {
    color: var(--muted-foreground);
  }
  .saved {
    color: var(--muted-foreground);
  }
  .saved strong {
    color: var(--foreground);
  }
  .deck-section {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .deck-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .deck-toolbar h2 {
    font-size: 18px;
    line-height: 24px;
    font-weight: 600;
  }
  :global(.new-menu-item) {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border-radius: 10px;
    font-size: 14px;
    line-height: 20px;
    cursor: pointer;
    outline: none;
  }
  :global(.new-menu-item[data-highlighted]) {
    background: var(--neutral-hover);
  }
  :global(.new-menu-item[data-destructive]) {
    color: var(--destructive);
  }
  .deck-table {
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--card);
    overflow: hidden;
  }
  .deck-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 64px 64px 64px 32px;
    align-items: center;
    gap: 8px;
    padding-inline: 16px;
    padding-block: 8px;
    border-bottom: 1px solid var(--border);
    background: var(--secondary);
    color: var(--muted-foreground);
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
  }
  .deck-head span:not(:first-child):not(:last-child) {
    text-align: center;
  }
  .deck-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .deck-list li + li {
    border-top: 1px solid var(--border);
  }
  .deck-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 32px;
    align-items: center;
    gap: 8px;
    min-height: 64px;
    padding-inline: 16px;
    background: transparent;
    transition: background 120ms;
  }
  .deck-row:hover {
    background: var(--neutral-hover);
  }
  .deck-open {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 64px 64px 64px;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: 64px;
    padding-block: 12px;
    border: 0;
    background: transparent;
    color: var(--foreground);
    text-align: left;
    cursor: pointer;
  }
  .deck-open:focus-visible {
    outline-offset: -2px;
  }
  .deck-action-placeholder {
    width: 32px;
    height: 32px;
  }
  .deck-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .deck-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    line-height: 20px;
    font-weight: 500;
  }
  .deck-meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    line-height: 16px;
    color: var(--muted-foreground);
  }
  .count {
    text-align: center;
    font-size: 14px;
    line-height: 20px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 640px) {
    .queue-card {
      align-items: stretch;
      flex-direction: column;
      padding: 16px;
    }
    .deck-head {
      grid-template-columns: minmax(0, 1fr) 40px 40px 40px 32px;
      gap: 4px;
      padding-inline: 12px;
    }
    .deck-row {
      grid-template-columns: minmax(0, 1fr) 32px;
      gap: 4px;
      padding-inline: 12px;
    }
    .deck-open {
      grid-template-columns: minmax(0, 1fr) 40px 40px 40px;
      gap: 4px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .deck-row {
      transition: none;
    }
  }
</style>
