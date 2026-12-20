<script lang="ts">
  import DictionaryPanel from "$lib/dictionary/DictionaryPanel.svelte";
  import type { DictionaryDefinition } from "$lib/dictionary/lookup";
  import type { AnalysisModel } from "$lib/analysis/state.svelte";
  import type { Analysis } from "./analysis";
  import { wordBreakdown } from "./breakdown";
  import { partOfSpeechLabel } from "./tokens";
  import { normalizeDisplayText } from "$lib/text";

  let {
    model,
    analysis,
    terms,
    editing = false,
    hidden = false,
  }: {
    model: AnalysisModel;
    analysis: Analysis;
    terms: string[];
    editing?: boolean;
    hidden?: boolean;
  } = $props();

  const parts = $derived(wordBreakdown(analysis.tokens));
  const displayedDefinitions = $derived(
    model.definitions.length
      ? model.definitions
      : model.saved?.definition
        ? [model.saved.definition]
        : [],
  );
</script>

<div
  id="analysis-pane-analysis"
  role="tabpanel"
  aria-labelledby="analysis-tab-analysis"
  {hidden}
  class="analysis-body"
>
  {#if model.loading}
    <div class="border-b border-border pb-3">
      <p class="mb-1 type-meta">Dictionary lookup</p>
      <p role="status" class="type-body text-muted-foreground">Looking up meaning…</p>
    </div>
  {/if}
  {#if model.error}<p
      role="alert"
      data-testid="dictionary-error"
      class="mb-3 type-body text-destructive"
    >
      {model.error}
      <button
        type="button"
        class="type-body font-medium text-destructive underline"
        onclick={() => model.lookup()}
      >
        Retry
      </button>
    </p>{/if}
  {#if !model.loading && displayedDefinitions.length}
    <DictionaryPanel
      definitions={displayedDefinitions}
      selected={model.selected}
      onSelect={(definition: DictionaryDefinition) => (model.selected = definition)}
    />
    {#if !model.definitions.length && model.saved}<p class="mt-3 type-meta">
        Saved meaning · available offline
      </p>{/if}
    <p class="mt-3 border-b border-border pb-3 type-meta">
      Dictionary form · <span lang="ko" class="font-[family-name:var(--font-korean)]">
        {normalizeDisplayText(
          model.matchedTerm || model.saved?.normalizedForm || terms[1] || analysis.word,
        )}
      </span>
    </p>
  {:else if !model.loading}
    <p class="mb-5 type-body text-muted-foreground">
      {model.error
        ? "You can still save this word with your own meaning."
        : "No dictionary meanings found."}
    </p>
  {/if}
  {#if !model.loading && parts.length}
    <section class="mt-5" aria-label="Word breakdown" data-testid="word-breakdown">
      <h3 class="mb-3 type-meta">Word breakdown</h3>
      <ol class="grid gap-3">
        {#each parts as part, index (index)}<li>
            <span class="font-[family-name:var(--font-korean)] type-body-lg" lang="ko">
              {normalizeDisplayText(part.term)}
            </span><span class="ml-2 type-meta">
              {partOfSpeechLabel(part.tag)}
            </span>{#if model.partMeanings[part.term]?.length}
              <p class="mt-1 type-body">
                {normalizeDisplayText(model.partMeanings[part.term][0].text)}
              </p>
            {:else if model.partErrors[part.term]}
              <p class="mt-1 type-meta">{model.partErrors[part.term]}</p>
            {:else if model.partsLoading}
              <p class="mt-1 type-meta">Looking up meaning…</p>
            {:else if model.partMeanings[part.term]}
              <p class="mt-1 type-meta">No dictionary meaning found.</p>
            {/if}
          </li>{/each}
      </ol>
    </section>
  {/if}
  {#if model.saveError && !editing}<p role="alert" class="mt-3 type-body text-destructive">
      {model.saveError}
    </p>{/if}
</div>

<style>
  .analysis-body {
    padding: 12px 20px 20px;
  }
</style>
