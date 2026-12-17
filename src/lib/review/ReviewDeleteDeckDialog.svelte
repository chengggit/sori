<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import * as Sheet from "$lib/components/ui/sheet";
  import { deleteDeck, type ReviewDeck } from "$lib/library/commands";
  import { normalizeDisplayText } from "$lib/text";

  let {
    open = $bindable(false),
    deck,
    onDeleted,
  }: {
    open?: boolean;
    deck: ReviewDeck | null;
    onDeleted?: () => void;
  } = $props();

  let deleting = $state(false);
  let error = $state("");

  $effect(() => {
    if (open) error = "";
  });

  async function confirmDelete() {
    if (!deck || deleting) return;
    deleting = true;
    error = "";
    const reply = await deleteDeck(deck.key);
    deleting = false;
    if (!reply.ok) {
      error = reply.error || "Could not delete deck.";
      return;
    }
    open = false;
    onDeleted?.();
  }
</script>

<Sheet.Root bind:open>
  <Sheet.Content
    data-testid="delete-deck-dialog"
    overlayProps={{ style: "backdrop-filter:none;" }}
    showCloseButton={!deleting}
    onEscapeKeydown={(event: Event) => {
      if (deleting) event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      if (deleting) event.preventDefault();
    }}
    class="max-w-md gap-0 rounded-2xl border-transparent pb-0"
  >
    <Sheet.Header>
      <Sheet.Title class="text-lg">Delete deck?</Sheet.Title>
      <Sheet.Description>
        Delete “{normalizeDisplayText(deck?.name ?? "")}”? Cards stay saved and can still match other
        decks.
      </Sheet.Description>
    </Sheet.Header>
    <div class="delete-body">
      {#if error}<p class="form-error" role="alert" data-testid="delete-deck-error">{error}</p>{/if}
      <div class="actions">
        <Button
          type="button"
          variant="outline"
          data-testid="delete-deck-cancel"
          disabled={deleting}
          onclick={() => (open = false)}
        >
          Cancel
        </Button>
        <Button
          variant="destructive"
          data-testid="delete-deck-confirm"
          disabled={deleting}
          onclick={() => void confirmDelete()}
        >
          {deleting ? "Deleting…" : "Delete deck"}
        </Button>
      </div>
    </div>
  </Sheet.Content>
</Sheet.Root>

<style>
  .delete-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 0 16px 16px;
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
</style>
