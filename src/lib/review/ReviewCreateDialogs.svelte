<script lang="ts">
  import { onDestroy } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Select } from "$lib/components/ui/select";
  import * as Sheet from "$lib/components/ui/sheet";
  import { createCard, createDeck, updateDeck, type ReviewDeck } from "$lib/library/commands";
  import { normalizeDisplayText } from "$lib/text";
  import {
    CARD_STATUS_OPTIONS,
    TYPE_OPTIONS,
    createFilterGroup,
    validateFilter,
    type CardStatus,
    type FilterGroup,
  } from "./filter";
  import ReviewFilterBuilder from "./ReviewFilterBuilder.svelte";

  let {
    cardOpen = $bindable(false),
    deckOpen = $bindable(false),
    editingDeck = $bindable<ReviewDeck | null>(null),
    onChanged,
  }: {
    cardOpen?: boolean;
    deckOpen?: boolean;
    editingDeck?: ReviewDeck | null;
    onChanged?: () => void;
  } = $props();

  let word = $state("");
  let definition = $state("");
  let example = $state("");
  let tags = $state("");
  let type = $state("noun");
  let status = $state<CardStatus>("new");
  let cardSaving = $state(false);
  let cardError = $state("");

  let deckName = $state("");
  let deckFilter = $state<FilterGroup>(createFilterGroup());
  let deckSaving = $state(false);
  let deckError = $state("");
  let deckWasOpen = false;

  $effect(() => {
    if (deckOpen && !deckWasOpen) {
      deckName = editingDeck ? normalizeDisplayText(editingDeck.name) : "";
      deckFilter = editingDeck
        ? structuredClone($state.snapshot(editingDeck.filter))
        : createFilterGroup();
      deckError = "";
    }
    deckWasOpen = deckOpen;
  });

  let active = true;
  onDestroy(() => {
    active = false;
  });

  const cardValid = $derived(word.trim().length > 0 && definition.trim().length > 0);
  const deckValid = $derived(deckName.trim().length > 0 && validateFilter(deckFilter) === "");

  function parseTags(value: string) {
    return [
      ...new Set(
        value
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ];
  }

  function resetCard() {
    word = "";
    definition = "";
    example = "";
    tags = "";
    type = "noun";
    status = "new";
    cardError = "";
  }

  function closeCard() {
    resetCard();
    cardOpen = false;
  }

  async function saveCard(event: SubmitEvent) {
    event.preventDefault();
    if (cardSaving) return;
    cardError = "";
    const wordValue = word.trim();
    const definitionValue = definition.trim();
    if (!wordValue || !definitionValue) {
      cardError = "Enter a word and definition.";
      return;
    }
    cardSaving = true;
    const reply = await createCard({
      word: wordValue,
      partOfSpeech: type,
      definition: definitionValue,
      exampleSentence: example.trim() || null,
      tags: parseTags(tags),
      status,
    });
    if (!active) return;
    cardSaving = false;
    if (!reply.ok) {
      cardError = reply.error || "Could not save card.";
      return;
    }
    resetCard();
    cardOpen = false;
    onChanged?.();
  }

  function resetDeck() {
    deckName = "";
    deckFilter = createFilterGroup();
    deckError = "";
    editingDeck = null;
  }

  function closeDeck() {
    resetDeck();
    deckOpen = false;
  }

  async function saveDeck(event: SubmitEvent) {
    event.preventDefault();
    if (deckSaving) return;
    deckError = "";
    const name = deckName.trim();
    if (!name) {
      deckError = "Enter a deck name.";
      return;
    }
    const filterError = validateFilter(deckFilter);
    if (filterError) {
      deckError = filterError;
      return;
    }
    const key = editingDeck?.key ?? null;
    deckSaving = true;
    const filter = $state.snapshot(deckFilter);
    const reply = key ? await updateDeck({ key, name, filter }) : await createDeck({ name, filter });
    if (!active) return;
    deckSaving = false;
    if (!reply.ok) {
      deckError = reply.error || (key ? "Could not save deck." : "Could not create deck.");
      return;
    }
    resetDeck();
    deckOpen = false;
    onChanged?.();
  }
</script>

<Sheet.Root bind:open={cardOpen}>
  <Sheet.Content
    data-testid="new-card-dialog"
    overlayProps={{ style: "backdrop-filter:none;" }}
    showCloseButton={!cardSaving}
    onEscapeKeydown={(event: Event) => {
      if (cardSaving) event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      if (cardSaving) event.preventDefault();
    }}
    class="max-w-md gap-0 rounded-2xl border-transparent pb-0"
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">Add flashcard</Sheet.Title>
      <Sheet.Description class="sr-only">Add a flashcard to review.</Sheet.Description>
    </Sheet.Header>
    <form class="create-form" onsubmit={saveCard}>
      <div class="field-row word-row">
        <label class="field">
          <span class="field-label">
            Korean Word / Phrase<span class="required" aria-hidden="true">*</span>
          </span>
          <Input
            data-testid="new-card-word"
            placeholder="e.g. 소금"
            lang="ko"
            maxlength={100}
            required
            disabled={cardSaving}
            bind:value={word}
            class="font-[family-name:var(--font-korean)]"
          />
        </label>
        <div class="field">
          <span class="field-label">Type</span>
          <Select
            label="Type"
            value={type}
            options={TYPE_OPTIONS}
            disabled={cardSaving}
            onValueChange={(value: string) => (type = value)}
          />
        </div>
      </div>
      <label class="field">
        <span class="field-label">
          Definition (Back)<span class="required" aria-hidden="true">*</span>
        </span>
        <textarea
          data-testid="new-card-definition"
          rows="2"
          required
          maxlength={32768}
          disabled={cardSaving}
          placeholder="Meaning or KRDict definition…"
          bind:value={definition}
          class="text-field"></textarea>
      </label>
      <label class="field">
        <span class="field-label">Example Sentence (Korean)</span>
        <Input
          data-testid="new-card-example"
          placeholder="Optional context sentence…"
          lang="ko"
          maxlength={16384}
          disabled={cardSaving}
          bind:value={example}
          class="font-[family-name:var(--font-korean)]"
        />
      </label>
      <div class="field-row tags-row">
        <label class="field">
          <span class="field-label">Tags</span>
          <Input
            data-testid="new-card-tags"
            placeholder="e.g. reading, verbs, science"
            maxlength={1100}
            disabled={cardSaving}
            bind:value={tags}
          />
        </label>
        <div class="field">
          <span class="field-label">SRS Status</span>
          <Select
            label="SRS Status"
            value={status}
            options={CARD_STATUS_OPTIONS}
            disabled={cardSaving}
            onValueChange={(value: string) => (status = value as CardStatus)}
          />
        </div>
      </div>
      {#if cardError}<p class="form-error" role="alert" data-testid="new-card-error">
          {cardError}
        </p>{/if}
      <div class="actions">
        <Button
          type="button"
          variant="outline"
          data-testid="new-card-cancel"
          disabled={cardSaving}
          onclick={closeCard}
        >
          Cancel
        </Button>
        <Button type="submit" data-testid="new-card-save" disabled={cardSaving || !cardValid}>
          {cardSaving ? "Saving…" : "Save card"}
        </Button>
      </div>
    </form>
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root bind:open={deckOpen}>
  <Sheet.Content
    data-testid="new-deck-dialog"
    overlayProps={{ style: "backdrop-filter:none;" }}
    showCloseButton={!deckSaving}
    onEscapeKeydown={(event: Event) => {
      if (deckSaving) event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      if (deckSaving) event.preventDefault();
    }}
    class="max-w-lg gap-0 rounded-2xl border-transparent pb-0"
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">{editingDeck ? "Edit deck" : "New deck"}</Sheet.Title>
      <Sheet.Description class="sr-only">
        {editingDeck ? "Update this filter deck." : "Create a filter deck to study matching cards."}
      </Sheet.Description>
    </Sheet.Header>
    <form class="create-form" onsubmit={saveDeck}>
      <label class="field">
        <span class="field-label">Name</span>
        <Input
          data-testid="new-deck-name"
          placeholder="e.g. Reading nouns"
          maxlength={100}
          disabled={deckSaving}
          bind:value={deckName}
        />
      </label>
      <div class="field">
        <span class="field-label">Filter</span>
        <ReviewFilterBuilder bind:group={deckFilter} />
      </div>
      {#if deckError}<p class="form-error" role="alert" data-testid="new-deck-error">
          {deckError}
        </p>{/if}
      <div class="actions">
        <Button
          type="button"
          variant="outline"
          data-testid="new-deck-cancel"
          disabled={deckSaving}
          onclick={closeDeck}
        >
          Cancel
        </Button>
        <Button type="submit" data-testid="new-deck-save" disabled={deckSaving || !deckValid}>
          {deckSaving
            ? editingDeck
              ? "Saving…"
              : "Creating…"
            : editingDeck
              ? "Save deck"
              : "Create deck"}
        </Button>
      </div>
    </form>
  </Sheet.Content>
</Sheet.Root>

<style>
  .create-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 0 16px 16px;
  }
  .field-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px;
  }
  .word-row {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  }
  .tags-row {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    font-size: 14px;
    line-height: 20px;
  }
  .field-label {
    font-size: 14px;
    line-height: 20px;
  }
  .required {
    margin-left: 4px;
    color: var(--muted-foreground);
  }
  .text-field {
    width: 100%;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--input);
    color: var(--foreground);
    font-size: 14px;
    line-height: 20px;
  }
  .form-error {
    font-size: 12px;
    line-height: 16px;
    color: var(--destructive);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  @media (max-width: 480px) {
    .field-row {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
