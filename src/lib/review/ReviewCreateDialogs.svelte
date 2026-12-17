<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Sheet from "$lib/components/ui/sheet";

  let {
    cardOpen = $bindable(false),
    deckOpen = $bindable(false),
  }: {
    cardOpen?: boolean;
    deckOpen?: boolean;
  } = $props();
</script>

<Sheet.Root bind:open={cardOpen}>
  <Sheet.Content
    data-testid="new-card-dialog"
    overlayProps={{ style: "backdrop-filter:none;" }}
    class="max-w-md gap-0 rounded-2xl border-transparent pb-0"
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">New card</Sheet.Title>
      <Sheet.Description>Add a word and its meaning to review.</Sheet.Description>
    </Sheet.Header>
    <form class="create-form" onsubmit={(event) => event.preventDefault()}>
      <label class="field">
        <span>Word</span>
        <Input
          data-testid="new-card-word"
          placeholder="e.g. 사랑"
          lang="ko"
          class="font-[family-name:var(--font-korean)]"
        />
      </label>
      <label class="field">
        <span>Meaning</span>
        <textarea
          data-testid="new-card-meaning"
          rows="3"
          placeholder="Add a meaning (optional)"
          class="text-field"></textarea>
      </label>
      <label class="field">
        <span>Note</span>
        <textarea
          data-testid="new-card-note"
          rows="2"
          placeholder="Add a note (optional)"
          class="text-field"></textarea>
      </label>
      <div class="actions">
        <Button
          type="button"
          variant="outline"
          data-testid="new-card-cancel"
          onclick={() => (cardOpen = false)}
        >
          Cancel
        </Button>
        <Button type="submit" disabled title="Creating cards isn't available yet.">Create card</Button>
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
      <Sheet.Description>Create a deck to group cards for review.</Sheet.Description>
    </Sheet.Header>
    <form class="create-form" onsubmit={(event) => event.preventDefault()}>
      <label class="field">
        <span>Name</span>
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
  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 14px;
    line-height: 20px;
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
  }
</style>
