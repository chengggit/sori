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
    <p class="status type-body text-muted-foreground" role="status" data-testid="review-decks-loading">
      Loading review decks…
    </p>
  {:else if model.error && !overview}
    <div class="load-error" role="alert">
      <p class="type-body text-destructive">{model.error}</p>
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
        <p class="type-body text-destructive">{model.error}</p>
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
        <h2 class="type-eyebrow" id="today-queue-heading">TODAY'S QUEUE</h2>
        <p class="queue-summary type-media-title" data-testid="review-queue-summary">
          <span>
            <strong class="font-semibold tabular-nums" data-testid="review-queue-due">
              {overview.dueReviews}
            </strong> due today
          </span>
          <span class="dot type-media-title text-muted-foreground" aria-hidden="true">·</span>
          <span>
            <strong class="font-semibold tabular-nums" data-testid="review-queue-new">
              {overview.newAvailable}
            </strong> new today
          </span>
          <span class="dot type-media-title text-muted-foreground" aria-hidden="true">·</span>
          <span class="saved type-media-title text-muted-foreground">
            <strong class="font-semibold text-foreground tabular-nums" data-testid="review-queue-saved">
              {overview.savedWords}
            </strong>
            saved
            {overview.savedWords === 1 ? "word" : "words"}
          </span>
        </p>
        {#if overview.newWords > 0 && overview.newAvailable === 0}
          <p class="queue-hint type-meta" data-testid="review-new-limit-hint">
            Daily new-card limit reached.
          </p>
        {/if}
      </div>
      <Button
        data-testid="review-study-now"
        disabled={overview.due === 0}
        onclick={() => onStudy(null, "All Saved Words")}
      >
        Review Now
      </Button>
    </section>

    <section class="deck-section" aria-labelledby="decks-heading">
      <div class="deck-toolbar">
        <h2 id="decks-heading" class="type-title">Decks</h2>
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
                class="new-menu-item type-body"
                onSelect={() => {
                  openingDialog = true;
                  cardOpen = true;
                }}
              >
                <CreditCard size={16} aria-hidden="true" />New card
              </DropdownMenu.Item>
              <DropdownMenu.Item
                data-testid="new-deck-item"
                class="new-menu-item type-body"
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
      {:else if overview.decks.length === 0}
        <EmptyState
          title="No decks yet"
          description="Use + New → New deck to create a filter over your saved words."
        >
          {#snippet icon()}<Folder size={32} aria-hidden="true" />{/snippet}
        </EmptyState>
      {:else}
        <div class="deck-table">
          <div class="deck-head" aria-hidden="true">
            <span class="type-meta font-medium">Deck</span>
            <span class="type-meta font-medium">New</span>
            <span class="type-meta font-medium">Learn</span>
            <span class="type-meta font-medium">Due</span>
            <span></span>
          </div>
          <ul class="deck-list">
            {#each overview.decks as deck (deck.key)}
              <li>
                <div class="deck-row" data-testid="deck-row" data-deck-key={deck.key}>
                  <button
                    type="button"
                    class="deck-open"
                    aria-label={`Study ${normalizeDisplayText(deck.name)}`}
                    onclick={() => onStudy(deck.key, normalizeDisplayText(deck.name))}
                  >
                    <span class="deck-info">
                      <span class="deck-name type-media-title">{normalizeDisplayText(deck.name)}</span>
                      <span class="deck-meta type-meta">
                        {normalizeDisplayText(
                          `${deck.totalWords} ${deck.totalWords === 1 ? "word" : "words"} · ${describeFilter(deck.filter)}`,
                        )}
                      </span>
                    </span>
                    <span
                      class="count type-media-title font-semibold tabular-nums"
                      data-testid="deck-new"
                    >
                      {deckCount(deck.newWords)}
                    </span>
                    <span
                      class="count type-media-title font-semibold tabular-nums"
                      data-testid="deck-learn"
                    >
                      {deckCount(deck.learningWords)}
                    </span>
                    <span
                      class="count type-media-title font-semibold tabular-nums"
                      data-testid="deck-due"
                    >
                      {deckCount(deck.dueReviews)}
                    </span>
                  </button>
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
                          class="new-menu-item type-body"
                          onSelect={() => editDeck(deck)}
                        >
                          <Pencil size={16} aria-hidden="true" />Edit deck
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          data-testid="delete-deck-item"
                          class="new-menu-item type-body"
                          data-destructive="true"
                          onSelect={() => requestDelete(deck)}
                        >
                          <Trash2 size={16} aria-hidden="true" />Delete deck
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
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
  .load-error {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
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
  .queue-summary {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px;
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
  :global(.new-menu-item) {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border-radius: 10px;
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
  }
  .deck-meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    text-align: center;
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
