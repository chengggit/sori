<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Select } from "$lib/components/ui/select";
  import * as Sheet from "$lib/components/ui/sheet";

  let {
    cardOpen = $bindable(false),
    deckOpen = $bindable(false),
    deckOptions = [{ value: "", label: "General Vocabulary" }],
  }: {
    cardOpen?: boolean;
    deckOpen?: boolean;
    deckOptions?: { value: string; label: string }[];
  } = $props();

  const typeOptions = [
    { value: "noun", label: "noun" },
    { value: "verb", label: "verb" },
    { value: "adjective", label: "adjective" },
    { value: "adverb", label: "adverb" },
    { value: "pronoun", label: "pronoun" },
    { value: "determiner", label: "determiner" },
    { value: "particle", label: "particle" },
    { value: "conjunction", label: "conjunction" },
    { value: "interjection", label: "interjection" },
    { value: "numeral", label: "numeral" },
    { value: "phrase", label: "phrase" },
  ];
  const statusOptions = [
    { value: "new", label: "New" },
    { value: "learning", label: "Learning" },
    { value: "due", label: "Due" },
  ];
  let type = $state("noun");
  let deck = $state("");
  let status = $state("new");
</script>

<Sheet.Root bind:open={cardOpen}>
  <Sheet.Content
    data-testid="new-card-dialog"
    overlayProps={{ style: "backdrop-filter:none;" }}
    class="max-w-md gap-0 rounded-2xl border-transparent pb-0"
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">Add flashcard</Sheet.Title>
      <Sheet.Description class="sr-only">Add a flashcard to review.</Sheet.Description>
    </Sheet.Header>
    <form class="create-form" onsubmit={(event) => event.preventDefault()}>
      <div class="field-row word-row">
        <label class="field">
          <span class="field-label">
            Korean Word / Phrase<span class="required" aria-hidden="true">*</span>
          </span>
          <Input
            data-testid="new-card-word"
            placeholder="e.g. 소금"
            lang="ko"
            required
            class="font-[family-name:var(--font-korean)]"
          />
        </label>
        <div class="field">
          <span class="field-label">Type</span>
          <Select
            label="Type"
            value={type}
            options={typeOptions}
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
          placeholder="Meaning or KRDict definition…"
          class="text-field"></textarea>
      </label>
      <label class="field">
        <span class="field-label">Example Sentence (Korean)</span>
        <Input
          data-testid="new-card-example"
          placeholder="Optional context sentence…"
          lang="ko"
          class="font-[family-name:var(--font-korean)]"
        />
      </label>
      <div class="field-row">
        <div class="field">
          <span class="field-label">Deck</span>
          <Select
            label="Deck"
            value={deck}
            options={deckOptions}
            onValueChange={(value: string) => (deck = value)}
          />
        </div>
        <div class="field">
          <span class="field-label">SRS Status</span>
          <Select
            label="SRS Status"
            value={status}
            options={statusOptions}
            onValueChange={(value: string) => (status = value)}
          />
        </div>
      </div>
      <div class="actions">
        <Button
          type="button"
          variant="outline"
          data-testid="new-card-cancel"
          onclick={() => (cardOpen = false)}
        >
          Cancel
        </Button>
        <Button type="submit" disabled title="Creating cards isn't available yet.">Save card</Button>
      </div>
    </form>
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root bind:open={deckOpen}>
  <Sheet.Content
    data-testid="new-deck-dialog"
    overlayProps={{ style: "backdrop-filter:none;" }}
    class="max-w-md gap-0 rounded-2xl border-transparent pb-0"
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">New deck</Sheet.Title>
      <Sheet.Description class="sr-only">Create a deck to group cards for review.</Sheet.Description>
    </Sheet.Header>
    <form class="create-form" onsubmit={(event) => event.preventDefault()}>
      <label class="field">
        <span class="field-label">Name</span>
        <Input data-testid="new-deck-name" placeholder="e.g. Travel Korean" />
      </label>
      <div class="actions">
        <Button
          type="button"
          variant="outline"
          data-testid="new-deck-cancel"
          onclick={() => (deckOpen = false)}
        >
          Cancel
        </Button>
        <Button type="submit" disabled title="Creating decks isn't available yet.">Create deck</Button>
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
