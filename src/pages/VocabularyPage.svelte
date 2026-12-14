<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    Bookmark,
    Search,
    ArrowUpDown,
    Filter,
    X,
    Download,
    Braces,
    FileSpreadsheet,
  } from "@lucide/svelte";
  import { DropdownMenu } from "bits-ui";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Select } from "$lib/components/ui/select";
  import * as Sheet from "$lib/components/ui/sheet";
  import WordCard from "$lib/vocabulary/WordCard.svelte";
  import WordDetails from "$lib/vocabulary/WordDetails.svelte";
  import WordForm from "$lib/vocabulary/WordForm.svelte";
  import { VocabularyModel } from "$lib/vocabulary/state.svelte";
  import { displayWord } from "$lib/vocabulary/entries";
  import {
    sortOptions,
    type VocabularyEntry,
    type WordDraft,
    type WordSort,
  } from "$lib/vocabulary/types";
  import { platform } from "../platform";

  const vocabulary = new VocabularyModel();
  let editing = $state<VocabularyEntry | null>(null),
    removing = $state<VocabularyEntry | null>(null);
  let editorOpen = $state(false),
    removalOpen = $state(false);
  let panelWidth = $state(500);
  let search: HTMLInputElement | null = $state(null);
  let detailTrigger: HTMLElement | null = null;
  let dialogTrigger: HTMLElement | null = null;
  onMount(() => {
    void vocabulary.load();
    const unsubscribe = platform.onEvent("library-changed", () => void vocabulary.load());
    return () => {
      vocabulary.dispose();
      unsubscribe();
    };
  });
  function closeDetails() {
    vocabulary.selectedId = null;
    void tick().then(() => {
      if (detailTrigger?.isConnected) detailTrigger.focus();
      else search?.focus();
    });
  }
  function edit(entry: VocabularyEntry, trigger = document.activeElement) {
    dialogTrigger = trigger instanceof HTMLElement ? trigger : null;
    editing = entry;
    vocabulary.editError = "";
    editorOpen = true;
  }
  function remove(entry: VocabularyEntry, trigger = document.activeElement) {
    dialogTrigger = trigger instanceof HTMLElement ? trigger : null;
    removing = entry;
    vocabulary.removeError = "";
    removalOpen = true;
  }
  function restoreDialogFocus(event: Event) {
    event.preventDefault();
    void tick().then(() => {
      if (dialogTrigger?.isConnected) dialogTrigger.focus();
      else search?.focus();
    });
  }
  function initial(entry: VocabularyEntry): WordDraft {
    return {
      word: entry.normalizedForm ?? "",
      meaning: entry.definition?.text ?? "",
      note: entry.definition?.note ?? "",
      tags: entry.tags,
    };
  }
</script>

<svelte:window
  onkeydown={(event: KeyboardEvent) => {
    if (
      event.key === "Escape" &&
      !event.defaultPrevented &&
      vocabulary.selected &&
      !editorOpen &&
      !removalOpen
    ) {
      event.preventDefault();
      closeDetails();
    }
  }}
/>
<div class="vocabulary-page" data-testid="vocabulary-page">
  <div class="filters">
    <div class="search-field">
      <Search size={16} aria-hidden="true" /><Input
        bind:ref={search}
        class="font-[family-name:var(--font-mixed)]"
        aria-label="Search vocabulary"
        placeholder="Search vocabulary…"
        bind:value={vocabulary.query}
      />
    </div>
    <div class="filters-end">
      <Select
        class="font-medium"
        label="Filter by type"
        value={vocabulary.typeFilter}
        options={vocabulary.types.map((type) => ({ value: type, label: type }))}
        style="width: 132px"
        onValueChange={(value: string) => (vocabulary.typeFilter = value)}
      >
        {#snippet icon()}<Filter size={14} aria-hidden="true" />{/snippet}
      </Select>
      <Select
        class="font-medium"
        label="Sort vocabulary"
        value={vocabulary.sort}
        options={sortOptions.map((sort) => ({ value: sort, label: sort }))}
        style="width: 132px"
        onValueChange={(value) => (vocabulary.sort = value as WordSort)}
      >
        {#snippet icon()}<ArrowUpDown size={14} aria-hidden="true" />{/snippet}
      </Select>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger disabled={!vocabulary.filtered.length || vocabulary.exporting}>
          {#snippet child({ props })}<Button
              {...props}
              variant="outline"
              class="h-[38px] font-medium"
              aria-label="Export vocabulary"
              data-testid="vocabulary-export"
            >
              <Download size={14} aria-hidden="true" />Export
            </Button>{/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={5}
            class="z-50 min-w-36 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none"
          >
            <DropdownMenu.Item
              disabled={vocabulary.exporting}
              onSelect={() => void vocabulary.export("json")}
              class="export-menu-item"
            >
              <Braces size={15} />Export JSON
            </DropdownMenu.Item>
            <DropdownMenu.Item
              disabled={vocabulary.exporting}
              onSelect={() => void vocabulary.export("csv")}
              class="export-menu-item"
            >
              <FileSpreadsheet size={15} />Export CSV
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  </div>
  <div class="list-meta">
    <p class="count" data-testid="vocabulary-count">{vocabulary.countLabel}</p>
    {#if vocabulary.exportMessage}<p
        class="export-status"
        role="status"
        data-testid="vocabulary-export-status"
      >
        {vocabulary.exportMessage}
      </p>{/if}
    {#if vocabulary.exportError}<p
        class="export-status error"
        role="alert"
        data-testid="vocabulary-export-error"
      >
        {vocabulary.exportError}
      </p>{/if}
  </div>
  {#if vocabulary.error}<div role="alert" class="load-error" data-testid="vocabulary-error">
      <p>{vocabulary.error}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={vocabulary.refreshing}
        onclick={() => void vocabulary.load()}
      >
        Retry
      </Button>
    </div>{/if}
  {#if vocabulary.loading}<p class="text-sm text-muted-foreground" role="status">
      Loading saved words…
    </p>{/if}
  {#if vocabulary.filtered.length}<ul class="word-list" data-testid="vocabulary-list">
      {#each vocabulary.filtered as entry (entry.id)}<li>
          <WordCard
            {entry}
            busy={vocabulary.busy}
            onDetails={(event: MouseEvent) => {
              detailTrigger = event.currentTarget as HTMLElement;
              vocabulary.selectedId = entry.id;
            }}
            onEdit={(trigger: HTMLButtonElement | null) => edit(entry, trigger)}
            onRemove={(trigger: HTMLButtonElement | null) => remove(entry, trigger)}
          />
        </li>{/each}
    </ul>
  {:else if !vocabulary.loading && !vocabulary.error}<div class="empty" data-testid="empty-vocabulary">
      {#if !vocabulary.entries.length}<Bookmark size={32} />
        <h2>No saved words yet</h2>
        <p>Save a word from Reader or a video to see it here.</p>{:else}<Search size={32} />
        <h2>No words match your search and filters.</h2>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => {
            vocabulary.clearFilters();
            search?.focus();
          }}
        >
          <X size={14} />Clear filters
        </Button>{/if}
    </div>{/if}
</div>
{#if vocabulary.selected}<WordDetails
    entry={vocabulary.selected}
    bind:width={panelWidth}
    onClose={closeDetails}
  />{/if}

<Sheet.Root bind:open={editorOpen}>
  <Sheet.Content
    showCloseButton={!vocabulary.busy}
    onCloseAutoFocus={restoreDialogFocus}
    class="max-w-[500px] gap-0 rounded-2xl border-transparent pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    onEscapeKeydown={(event: Event) => {
      if (vocabulary.busy) event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      if (vocabulary.busy) event.preventDefault();
    }}
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">Edit saved word</Sheet.Title><Sheet.Description class="sr-only">
        Update the dictionary form, meaning, tags and note for this saved selection.
      </Sheet.Description>
    </Sheet.Header>
    <div class="px-5 pb-5" data-testid="vocabulary-editor">
      {#if editing}{#key editing.id}<WordForm
            mode="edit"
            saved
            initial={initial(editing)}
            saving={vocabulary.busy}
            error={vocabulary.editError}
            onSave={(draft: WordDraft) => vocabulary.save(editing!.id, draft)}
            onClose={() => (editorOpen = false)}
          />{/key}{/if}
    </div>
  </Sheet.Content>
</Sheet.Root>
<Sheet.Root bind:open={removalOpen}>
  <Sheet.Content
    showCloseButton={!vocabulary.busy}
    onCloseAutoFocus={restoreDialogFocus}
    class="max-w-[380px] gap-0 rounded-2xl border-transparent pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    onEscapeKeydown={(event: Event) => {
      if (vocabulary.busy) event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      if (vocabulary.busy) event.preventDefault();
    }}
  >
    <Sheet.Header>
      <Sheet.Title>Remove saved word?</Sheet.Title><Sheet.Description>
        Remove “{removing ? displayWord(removing) : ""}” from Vocabulary?
      </Sheet.Description>
    </Sheet.Header>
    <div class="px-5 pb-5" data-testid="vocabulary-delete">
      {#if vocabulary.removeError}<p role="alert" class="mb-4 text-sm text-destructive">
          {vocabulary.removeError}
        </p>{/if}
      <div class="flex justify-end gap-2">
        <Button variant="outline" disabled={vocabulary.busy} onclick={() => (removalOpen = false)}>
          Cancel
        </Button><Button
          disabled={vocabulary.busy}
          onclick={async () => {
            if (removing && (await vocabulary.remove(removing.id))) {
              removalOpen = false;
              void tick().then(() => search?.focus());
            }
          }}
        >
          Remove
        </Button>
      </div>
    </div>
  </Sheet.Content>
</Sheet.Root>

<style>
  .list-meta {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }
  .count {
    color: var(--muted-foreground);
    font-size: 12px;
    margin-bottom: 0;
  }
  .export-status {
    font-size: 12px;
    color: var(--muted-foreground);
  }
  .export-status.error {
    color: var(--destructive);
  }
  :global(.export-menu-item) {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 9px;
    border-radius: 5px;
    font-size: 12px;
    cursor: pointer;
    outline: none;
  }
  :global(.export-menu-item[data-highlighted]) {
    background: var(--neutral-hover);
  }
  :global(.export-menu-item[data-disabled]) {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .filters {
    display: flex;
    gap: 8px;
    margin-bottom: 14px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .search-field {
    position: relative;
    flex: 1;
    min-width: 200px;
    max-width: 560px;
  }
  .filters-end {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .search-field :global(svg) {
    position: absolute;
    left: 12px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--muted-foreground);
    pointer-events: none;
    z-index: 1;
  }
  .search-field :global(input) {
    padding-left: 36px;
    border-radius: 12px;
    height: 38px;
  }
  .word-list {
    display: grid;
    gap: 8px;
  }
  .load-error {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 14px;
    font-size: 14px;
    color: var(--destructive);
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 12px;
    min-height: 288px;
    padding: 24px;
    color: var(--muted-foreground);
  }
  .empty h2 {
    font-weight: 600;
    color: var(--foreground);
  }
  .empty p {
    font-size: 14px;
  }
</style>
