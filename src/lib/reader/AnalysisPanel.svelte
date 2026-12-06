<script lang="ts">
  import { dictionarySessionKey, type DictionarySessionCache } from "$lib/dictionary/session-cache";
  import { Bookmark } from "@lucide/svelte";
  import { onMount, onDestroy, tick, getContext } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { normalizeDisplayText } from "$lib/text";
  import type { Analysis } from "./analysis";
  import { wholeWordTerms } from "./breakdown";
  import { AnalysisModel, type WordSource, type WordDraft } from "$lib/analysis/state.svelte";
  import SaveWordPanel from "$lib/analysis/SaveWordPanel.svelte";
  import { embedSettings, loadEmbedSettings } from "$lib/dictionary/embed-settings";
  import {
    embeddedLookupUrl,
    embeddedProviders,
    type EmbeddedProvider,
  } from "$lib/dictionary/embedded";
  import AnalysisTabs from "./AnalysisTabs.svelte";
  import AnalysisContent from "./AnalysisContent.svelte";
  import AnalysisSources from "./AnalysisSources.svelte";
  import DictionaryPanes from "./DictionaryPanes.svelte";

  let {
    analysis,
    source,
    onClose,
    docked = false,
    active = true,
  }: {
    analysis: Analysis;
    source?: WordSource;
    onClose?: () => void;
    docked?: boolean;
    active?: boolean;
  } = $props();
  const model = new AnalysisModel(getContext<DictionarySessionCache | undefined>(dictionarySessionKey));
  let panel: HTMLElement | null = $state(null);
  let activeTab = $state("analysis");
  let editing = $state(false);
  let draft = $state<WordDraft>({ word: "", meaning: "", note: "", tags: [] });
  let cancelTabDrag = $state<(() => boolean) | null>(null);

  let bookmark: HTMLButtonElement | null = $state(null);
  const terms = $derived(analysis.lookupTerms ?? wholeWordTerms(analysis.word, analysis.tokens));

  $effect(() => {
    model.start(analysis, source);
    editing = false;
  });
  $effect(() => {
    if (activeTab !== "analysis" && !$embedSettings.enabled.includes(activeTab)) activeTab = "analysis";
  });
  onMount(() => loadEmbedSettings());
  onDestroy(() => model.destroy());
  function label(id: string) {
    return (
      embeddedProviders.find((entry) => entry.value === id)?.label ??
      (() => {
        const custom = $embedSettings.custom.find((entry) => entry.id === id);
        return custom?.label || (custom ? new URL(custom.url).hostname : id);
      })()
    );
  }
  function url(id: string) {
    const custom = $embedSettings.custom.find((entry) => entry.id === id);
    return embeddedLookupUrl(custom ? "custom" : (id as EmbeddedProvider), analysis.word, custom?.url);
  }
  function showTab(id: string) {
    activeTab = id;
  }
  function reorder(from: string, to: string) {
    const order = [...$embedSettings.order];
    const start = order.indexOf(from),
      end = order.indexOf(to);
    if (start < 0 || end < 0 || start === end) return;
    order.splice(start, 1);
    order.splice(end, 0, from);
    embedSettings.update((value) => ({
      ...value,
      order,
      enabled: order.filter((entry) => value.enabled.includes(entry)),
    }));
  }
  function openEditor() {
    const saved = model.saved;
    const definition = saved?.definition ?? model.selected;
    draft = {
      word: normalizeDisplayText(
        saved?.normalizedForm || definition?.term || terms[1] || analysis.word,
      ),
      meaning: definition?.text ?? "",
      note: definition?.note ?? "",
      tags: saved?.tags ?? [],
    };
    model.saveError = "";
    editing = true;
  }
  function closeEditor() {
    editing = false;
    void tick().then(() => bookmark?.focus());
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape" && cancelTabDrag?.()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key !== "Escape" || model.saving) return;
    if (editing) {
      event.preventDefault();
      event.stopPropagation();
      closeEditor();
    } else if (onClose) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }
</script>

<svelte:window
  onkeydown={(event: KeyboardEvent) => {
    if (active && panel?.contains(document.activeElement)) onKey(event);
  }}
/>
<section
  bind:this={panel}
  class="analysis"
  class:docked
  aria-label="Word analysis"
  data-testid={active ? "analysis-panel" : undefined}
>
  <AnalysisTabs
    {activeTab}
    enabled={$embedSettings.enabled}
    {label}
    onSelect={showTab}
    onReorder={reorder}
    {onClose}
    bind:cancelDrag={cancelTabDrag}
  />
  <header class="word-header">
    <h2 lang="ko">{normalizeDisplayText(analysis.word)}</h2>
    <Button
      bind:ref={bookmark}
      variant="ghost"
      size="icon-sm"
      aria-label={editing ? "Close word editor" : model.saved ? "Edit saved word" : "Save word"}
      aria-pressed={!!model.saved}
      disabled={!source}
      title={source ? "Save word" : "Open a document or video to save vocabulary"}
      onclick={() => (editing ? closeEditor() : openEditor())}
    >
      <Bookmark size={19} fill={model.saved ? "currentColor" : "none"} />
    </Button>
  </header>
  <div class="body">
    <AnalysisContent {model} {analysis} {terms} {editing} hidden={activeTab !== "analysis"} />
    <DictionaryPanes {activeTab} {active} {editing} word={analysis.word} {label} {url} {onClose} />
  </div>
  {#if editing}
    <SaveWordPanel
      initial={draft}
      saved={!!model.saved}
      saving={model.saving}
      error={model.saveError}
      onSave={(draft: WordDraft) => model.save(draft)}
      onRemove={() => model.remove()}
      onClose={closeEditor}
    />
  {:else if activeTab === "analysis"}
    <AnalysisSources {model} />
  {/if}
</section>

<style>
  .analysis {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: calc(var(--app-height) - 80px);
    min-height: 440px;
    overflow: hidden;
    background: var(--card);
    border: 1px solid var(--border);
  }
  .analysis.docked {
    height: 100%;
    min-height: 0;
    border-top: 0;
    border-bottom: 0;
    border-right: 0;
  }
  .word-header {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 15px 20px 22px;
    flex-shrink: 0;
  }
  h2 {
    font-family: var(--font-korean);
    font-size: 19px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .body {
    min-height: 0;
    flex: 1;
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: auto;
  }
</style>
