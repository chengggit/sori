<script lang="ts">
  import { onMount } from "svelte";
  import { Braces, ChevronDown, Download, FileSpreadsheet, Upload } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { DropdownMenu } from "bits-ui";
  import { Input } from "$lib/components/ui/input";
  import { ReviewSettingsModel } from "./review-settings.svelte";

  const model = new ReviewSettingsModel();
  let newCards = $state<number | string>(10);
  let sessionLimit = $state<number | string>(0);
  let validationError = $state("");

  function load() {
    validationError = "";
    void model.loadLimits().then(() => {
      if (model.limitsReady) {
        newCards = model.limits.newCardsPerDay;
        sessionLimit = model.limits.sessionLimit;
      }
    });
  }

  function parseLimit(value: number | string): number | null {
    if (typeof value === "string" && !value.trim()) return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= 999 ? parsed : null;
  }

  async function commitLimits() {
    validationError = "";
    const perDay = parseLimit(newCards);
    if (perDay === null) {
      validationError = "Enter a new-card limit between 0 and 999.";
      return;
    }
    const limit = parseLimit(sessionLimit);
    if (limit === null) {
      validationError = "Enter a session limit between 0 and 999.";
      return;
    }
    if (
      model.limitsReady &&
      perDay === model.limits.newCardsPerDay &&
      limit === model.limits.sessionLimit
    ) {
      return;
    }
    if (await model.saveLimits({ newCardsPerDay: perDay, sessionLimit: limit })) {
      newCards = model.limits.newCardsPerDay;
      sessionLimit = model.limits.sessionLimit;
    }
  }

  onMount(() => {
    load();
    void model.loadVocabularyCount();
    return () => model.dispose();
  });
</script>

<section
  class="settings-form review-settings"
  data-testid="review-settings"
  aria-label="Review settings"
>
  <h2 class="type-content-card-title">Review limits</h2>
  {#if model.limitsLoading}
    <p class="hint type-micro font-normal text-muted-foreground" role="status">
      Loading review limits…
    </p>
  {:else if !model.limitsReady}
    <div class="load-error" role="alert">
      <p class="type-meta text-destructive">{model.limitsError || "Could not read review limits."}</p>
      <Button variant="outline" size="sm" class="text-foreground" onclick={load}>Retry</Button>
    </div>
  {:else}
    <div class="limit-grid">
      <label>
        <span class="type-label">New cards per day</span>
        <Input
          type="number"
          min="0"
          max="999"
          step="1"
          aria-label="New cards per day"
          data-testid="review-new-cards"
          compact
          disabled={model.limitsSaving}
          bind:value={newCards}
          onchange={commitLimits}
        />
        <span class="hint type-micro font-normal text-muted-foreground">
          0 pauses new cards; due reviews still appear.
        </span>
      </label>
      <label>
        <span class="type-label">Cards per session</span>
        <Input
          type="number"
          min="0"
          max="999"
          step="1"
          aria-label="Cards per session"
          data-testid="review-session-limit"
          compact
          disabled={model.limitsSaving}
          bind:value={sessionLimit}
          onchange={commitLimits}
        />
        <span class="hint type-micro font-normal text-muted-foreground">
          0 means no limit. Due reviews come first.
        </span>
      </label>
    </div>
  {/if}
  {#if validationError || (model.limitsReady && model.limitsError)}
    <p class="error type-meta text-destructive" role="alert" data-testid="review-limits-error">
      {validationError || model.limitsError}
    </p>
  {/if}
  {#if model.limitsMessage}
    <p class="status type-meta" role="status" data-testid="review-limits-status">
      {model.limitsMessage}
    </p>
  {/if}

  <section class="backup-section" aria-labelledby="vocabulary-backup-heading">
    <h2 class="type-content-card-title" id="vocabulary-backup-heading">Vocabulary backup</h2>
    <div class="backup-actions">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}<Button
              {...props}
              variant="outline"
              size="sm"
              data-testid="review-export"
              disabled={model.backupBusy || model.savedWords === 0}
            >
              <Download size={14} aria-hidden="true" />Export<ChevronDown
                size={14}
                aria-hidden="true"
              />
            </Button>{/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            class="z-50 min-w-36 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none"
          >
            <DropdownMenu.Item
              data-testid="review-export-json"
              class="export-item type-button"
              disabled={model.backupBusy || model.savedWords === 0}
              onSelect={() => void model.export("json")}
            >
              <Braces size={14} aria-hidden="true" />Export JSON
            </DropdownMenu.Item>
            <DropdownMenu.Item
              data-testid="review-export-csv"
              class="export-item type-button"
              disabled={model.backupBusy || model.savedWords === 0}
              onSelect={() => void model.export("csv")}
            >
              <FileSpreadsheet size={14} aria-hidden="true" />Export CSV
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <Button
        variant="outline"
        size="sm"
        data-testid="review-import"
        disabled={model.backupBusy}
        onclick={() => void model.importBackup()}
      >
        <Upload size={14} aria-hidden="true" />Import JSON
      </Button>
    </div>
    {#if model.backupMessage}
      <p class="status type-meta" role="status" data-testid="review-backup-status">
        {model.backupMessage}
      </p>
    {/if}
    {#if model.backupError}
      <p class="error type-meta text-destructive" role="alert" data-testid="review-backup-error">
        {model.backupError}
      </p>
    {/if}
  </section>
</section>

<style>
  .limit-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 16px;
  }
  .backup-section {
    display: grid;
    gap: 8px;
    margin-top: 10px;
  }
  .backup-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  :global(.export-item) {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 10px;
    cursor: pointer;
    outline: none;
  }
  :global(.export-item[data-highlighted]) {
    background: var(--neutral-hover);
  }
  .load-error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }
  @media (max-width: 640px) {
    .limit-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
