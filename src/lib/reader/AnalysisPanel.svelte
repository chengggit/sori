<script lang="ts">
  import { dictionarySessionKey, type DictionarySessionCache } from "$lib/dictionary/session-cache";
  import { Portal } from "bits-ui";
  import { Bookmark, X } from "@lucide/svelte";
  import { onMount, onDestroy, tick, getContext } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { normalizeDisplayText } from "$lib/text";
  import type { Analysis } from "./analysis";
  import { wordBreakdown, wholeWordTerms } from "./breakdown";
  import { partOfSpeechLabel } from "./tokens";
  import { AnalysisModel, type WordSource, type WordDraft } from "$lib/analysis/state.svelte";
  import SaveWordPanel from "$lib/analysis/SaveWordPanel.svelte";
  import KrdictPanel from "$lib/dictionary/KrdictPanel.svelte";
  import DictionaryPanel from "$lib/dictionary/DictionaryPanel.svelte";
  import type { DictionaryDefinition } from "$lib/dictionary/lookup";
  import { embedSettings, loadEmbedSettings } from "$lib/dictionary/embed-settings";
  import {
    embeddedLookupUrl,
    embeddedProviders,
    type EmbeddedProvider,
  } from "$lib/dictionary/embedded";
  import { openExternal } from "$lib/dictionary/lookup";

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
  let frames = $state<string[]>([]);
  let frameErrors = $state<Record<string, string>>({});
  let loadedFrames = $state<Record<string, string>>({});
  let editing = $state(false);
  let draft = $state<WordDraft>({ word: "", meaning: "", note: "", tags: [] });
  type TabPosition = { id: string; left: number; width: number; center: number };
  type TabDrag = {
    id: string;
    from: number;
    to: number;
    x: number;
    y: number;
    width: number;
    height: number;
    offset: number;
    scale: number;
    positions: TabPosition[];
  };
  let tabDrag = $state<TabDrag | null>(null);
  let pendingTabDrag: { pointer: number; startX: number; drag: TabDrag } | null = null;
  let suppressTabClick = false;

  let bookmark: HTMLButtonElement | null = $state(null);
  // Pending dismissal timers; they never drive rendering.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const parts = $derived(wordBreakdown(analysis.tokens));
  const terms = $derived(analysis.lookupTerms ?? wholeWordTerms(analysis.word, analysis.tokens));
  const sources = $derived([
    // Deduplicates the derived list; the Map itself is not reactive state.
    ...new Map(
      [
        ...model.definitions,
        ...Object.values(model.partMeanings).flat(),
        ...(model.saved?.definition ? [model.saved.definition] : []),
      ]
        .filter((definition) => definition.sourceUrl.startsWith("https://"))
        .map((definition) => [`${definition.sourceUrl}\0${definition.term}`, definition]),
    ).values(),
  ]);
  const displayedDefinitions = $derived(
    model.definitions.length
      ? model.definitions
      : model.saved?.definition
        ? [model.saved.definition]
        : [],
  );

  $effect(() => {
    model.start(analysis, source);
    editing = false;
  });
  $effect(() => {
    if (activeTab !== "analysis" && !$embedSettings.enabled.includes(activeTab)) activeTab = "analysis";
  });
  onMount(() => loadEmbedSettings());
  onDestroy(() => {
    model.destroy();
    for (const timer of timers.values()) clearTimeout(timer);
  });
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
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    activeTab = id;
    if (id !== "analysis" && !frames.includes(id)) frames = [...frames, id];
    for (const key of frames)
      if (key !== id)
        timers.set(
          key,
          setTimeout(() => {
            frames = frames.filter((entry) => entry !== key);
            delete loadedFrames[key];
            delete frameErrors[key];
            timers.delete(key);
          }, 30_000),
        );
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
  function startTabDrag(event: PointerEvent, id: string) {
    suppressTabClick = false;
    if (id === "analysis" || event.button !== 0) return;
    const button = event.currentTarget as HTMLButtonElement;
    const tabs = button.closest(".tabs")!;
    const positions = [...tabs.querySelectorAll<HTMLElement>("[data-reorder-id]")].map((tab) => {
      const rect = tab.getBoundingClientRect();
      return {
        id: tab.dataset.reorderId!,
        left: rect.left,
        width: rect.width,
        center: rect.left + rect.width / 2,
      };
    });
    const from = positions.findIndex((tab) => tab.id === id);
    const rect = button.getBoundingClientRect();
    const scale = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    suppressTabClick = false;
    pendingTabDrag = {
      pointer: event.pointerId,
      startX: event.clientX,
      drag: {
        id,
        from,
        to: from,
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        offset: 0,
        scale,
        positions,
      },
    };
    button.setPointerCapture(event.pointerId);
  }
  function moveTabDrag(event: PointerEvent) {
    if (!pendingTabDrag || pendingTabDrag.pointer !== event.pointerId) return;
    const offset = event.clientX - pendingTabDrag.startX;
    if (!tabDrag && Math.abs(offset) < 5) return;
    event.preventDefault();
    suppressTabClick = true;
    const drag = pendingTabDrag.drag;
    const center = drag.x + drag.width / 2 + offset;
    let to = drag.from;
    for (let index = 0; index < drag.positions.length; index++) {
      if (
        Math.abs(center - drag.positions[index].center) < Math.abs(center - drag.positions[to].center)
      )
        to = index;
    }
    tabDrag = { ...drag, offset, to };
  }
  function finishTabDrag(cancel = false) {
    const drag = tabDrag;
    tabDrag = null;
    pendingTabDrag = null;
    if (!cancel && drag && drag.from !== drag.to) reorder(drag.id, drag.positions[drag.to].id);
  }
  function tabTransform(id: string) {
    if (!tabDrag || id === tabDrag.id) return "";
    const index = tabDrag.positions.findIndex((tab) => tab.id === id);
    if (tabDrag.to > tabDrag.from && index > tabDrag.from && index <= tabDrag.to)
      return `translateX(${-tabDrag.width / tabDrag.scale}px)`;
    if (tabDrag.to < tabDrag.from && index >= tabDrag.to && index < tabDrag.from)
      return `translateX(${tabDrag.width / tabDrag.scale}px)`;
    return "";
  }
  async function tabKey(event: KeyboardEvent, id: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const ids = ["analysis", ...$embedSettings.enabled];
    const index = ids.indexOf(id);
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? ids[0]
        : event.key === "End"
          ? ids.at(-1)!
          : ids[(index + (event.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
    showTab(next);
    await tick();
    document.getElementById(`analysis-tab-${next}`)?.focus();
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
    if (event.key === "Escape" && pendingTabDrag) {
      event.preventDefault();
      event.stopPropagation();
      finishTabDrag(true);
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
  <div class="tabs-row">
    <div role="tablist" aria-label="Word tools" class="tabs select-none">
      {#each ["analysis", ...$embedSettings.enabled] as id (id)}
        <button
          type="button"
          role="tab"
          id={`analysis-tab-${id}`}
          aria-controls={`analysis-pane-${id}`}
          aria-selected={activeTab === id}
          tabindex={activeTab === id ? 0 : -1}
          class:active={activeTab === id}
          data-reorder-id={id === "analysis" ? undefined : id}
          class:drag-source={tabDrag?.id === id}
          style:transform={tabTransform(id)}
          onpointerdown={(event) => startTabDrag(event, id)}
          onpointermove={moveTabDrag}
          onpointerup={() => finishTabDrag()}
          onpointercancel={() => finishTabDrag(true)}
          onlostpointercapture={() => finishTabDrag(true)}
          onkeydown={(event) => tabKey(event, id)}
          onclick={(event) => {
            if (suppressTabClick && event.detail > 0) {
              suppressTabClick = false;
              return;
            }
            showTab(id);
          }}
          data-testid={id === "analysis" ? "analysis-tab" : `embed-tab-${id}`}
          title={id === "analysis" ? "Analysis" : `${label(id)} · Drag to reorder`}
        >
          {id === "analysis" ? "Analysis" : label(id)}
        </button>
      {/each}
    </div>
    {#if onClose}<Button
        variant="ghost"
        size="icon-sm"
        class="shrink-0"
        aria-label="Close analysis"
        onclick={onClose}
      >
        <X size={16} />
      </Button>{/if}
  </div>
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
    <div
      id="analysis-pane-analysis"
      role="tabpanel"
      aria-labelledby="analysis-tab-analysis"
      hidden={activeTab !== "analysis"}
      class="analysis-body"
    >
      {#if model.loading}
        <div class="border-b border-border pb-3 text-muted-foreground">
          <p class="mb-1 text-xs">Dictionary lookup</p>
          <p role="status" class="text-sm">Looking up meaning…</p>
        </div>
      {/if}
      {#if model.error}<p
          role="alert"
          data-testid="dictionary-error"
          class="mb-3 text-sm text-destructive"
        >
          {model.error}
          <button type="button" class="underline" onclick={() => model.lookup()}>Retry</button>
        </p>{/if}
      {#if !model.loading && displayedDefinitions.length}
        <DictionaryPanel
          definitions={displayedDefinitions}
          selected={model.selected}
          onSelect={(definition: DictionaryDefinition) => (model.selected = definition)}
        />
        {#if !model.definitions.length && model.saved}<p class="mt-3 text-xs text-muted-foreground">
            Saved meaning · available offline
          </p>{/if}
        <p class="mt-3 border-b border-border pb-3 text-xs text-muted-foreground">
          Dictionary form · <span lang="ko">
            {model.matchedTerm || model.saved?.normalizedForm || terms[1] || analysis.word}
          </span>
        </p>
      {:else if !model.loading}
        <p class="mb-5 text-sm text-muted-foreground">
          {model.error
            ? "You can still save this word with your own meaning."
            : "No dictionary meanings found."}
        </p>
      {/if}
      {#if !model.loading && parts.length}
        <section class="mt-5" aria-label="Word breakdown" data-testid="word-breakdown">
          <h3 class="mb-3 text-xs text-muted-foreground">Word breakdown</h3>
          <ol class="grid gap-3">
            {#each parts as part, index (index)}<li>
                <span class="font-[family-name:var(--font-korean)]" lang="ko">{part.term}</span><span
                  class="ml-2 text-xs text-muted-foreground"
                >
                  {partOfSpeechLabel(part.tag)}
                </span>{#if model.partMeanings[part.term]?.length}
                  <p class="mt-1 text-sm">{model.partMeanings[part.term][0].text}</p>
                {:else if model.partErrors[part.term]}
                  <p class="mt-1 text-xs text-muted-foreground">{model.partErrors[part.term]}</p>
                {:else if model.partsLoading}
                  <p class="mt-1 text-xs text-muted-foreground">Looking up meaning…</p>
                {:else if model.partMeanings[part.term]}
                  <p class="mt-1 text-xs text-muted-foreground">No dictionary meaning found.</p>
                {/if}
              </li>{/each}
          </ol>
        </section>
      {/if}
      {#if model.saveError && !editing}<p role="alert" class="mt-3 text-sm text-destructive">
          {model.saveError}
        </p>{/if}
    </div>
    {#each frames.filter((id) => $embedSettings.enabled.includes(id)) as id (id)}
      <div
        id={`analysis-pane-${id}`}
        role="tabpanel"
        aria-labelledby={`analysis-tab-${id}`}
        class="frame-pane"
        style:display={activeTab === id ? "flex" : "none"}
        data-testid={`embed-frame-${id}`}
      >
        <div class="browser-link">
          <button
            type="button"
            class="text-xs text-muted-foreground underline"
            onclick={() => void openExternal(url(id))}
          >
            Open in browser
          </button>
        </div>
        {#if id === "krdict"}
          <KrdictPanel
            word={analysis.word}
            active={active && activeTab === "krdict" && !editing}
            onEscape={() => onClose?.()}
          />
        {:else}
          {#if loadedFrames[id] !== url(id) || frameErrors[id]}
            <p class="px-5 pb-2 text-xs text-muted-foreground">
              {frameErrors[id] || "If the dictionary doesn't load here, open it in your browser."}
            </p>
          {/if}
          <iframe
            title={label(id)}
            src={url(id)}
            sandbox="allow-scripts allow-same-origin allow-popups"
            onload={(event) => {
              if (event.currentTarget instanceof HTMLIFrameElement) {
                loadedFrames[id] = event.currentTarget.src;
                delete frameErrors[id];
              }
            }}
            onerror={() =>
              (frameErrors[id] = "This dictionary could not load here. Open it in your browser.")}
          ></iframe>
        {/if}
      </div>
    {/each}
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
    <details class="sources">
      <summary>Sources</summary>
      {#if sources.length}<div class="grid gap-2 pt-2">
          {#each sources as source (`${source.sourceUrl}\0${source.term}`)}
            <p>
              <a
                href={source.sourceUrl}
                class="underline"
                lang="ko"
                onclick={(event) => {
                  event.preventDefault();
                  void openExternal(source.sourceUrl);
                }}
              >
                {normalizeDisplayText(source.term)}
              </a>
              <span>
                · {source.sourceUrl.includes("wiktionary.org") ? "Wiktionary" : "KRDict"}
              </span>
            </p>
          {/each}
          {#if sources.some((source) => source.sourceUrl.includes("wiktionary.org"))}
            <p>
              Wiktionary definitions are licensed under
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                class="underline"
                onclick={(event) => {
                  event.preventDefault();
                  void openExternal("https://creativecommons.org/licenses/by-sa/4.0/");
                }}
              >
                CC BY-SA 4.0
              </a>.
            </p>
          {/if}
        </div>{/if}
    </details>
  {/if}
</section>

{#if tabDrag}
  <Portal
    to={document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined}
  >
    <div
      class="tab-drag-preview"
      aria-hidden="true"
      data-testid="tab-drag-preview"
      style:left={`${tabDrag.x / tabDrag.scale}px`}
      style:top={`${tabDrag.y / tabDrag.scale}px`}
      style:width={`${tabDrag.width / tabDrag.scale}px`}
      style:height={`${tabDrag.height / tabDrag.scale}px`}
      style:transform={`translateX(${tabDrag.offset / tabDrag.scale}px) translateY(-3px) scale(1.03)`}
    >
      {label(tabDrag.id)}
    </div>
  </Portal>
{/if}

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
  .tabs-row {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 4px 8px 0;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .tabs {
    display: flex;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
  }
  .tabs button {
    cursor: default;
    flex: 1 0 auto;
    min-width: 90px;
    padding: 10px 15px;
    font-size: 13px;
    color: var(--muted-foreground);
    border: 1px solid transparent;
    border-bottom: 0;
    border-radius: 12px 12px 0 0;
    transition: transform 140ms ease-out;
    touch-action: pan-y;
  }
  .tabs button[data-reorder-id] {
    cursor: default;
  }
  .tabs button.drag-source,
  .tabs button.active.drag-source {
    color: transparent;
    background: var(--neutral-hover);
    box-shadow: inset 0 0 0 1px var(--border);
    cursor: default;
  }
  .tab-drag-preview {
    position: fixed;
    z-index: 100;
    display: grid;
    place-items: center;
    padding: 10px 15px;
    font-size: 13px;
    color: var(--foreground);
    border-radius: 10px;
    background: var(--card);
    box-shadow:
      0 0 0 1px var(--border),
      0 10px 24px rgb(0 0 0 / 22%);
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .tabs button {
      transition: none;
    }
  }
  .tabs button.active {
    color: var(--foreground);
    background: var(--card);
    border-color: var(--border);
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
  .analysis-body {
    padding: 12px 20px 20px;
  }
  .frame-pane {
    flex: 1;
    min-height: 300px;
    flex-direction: column;
  }
  .browser-link {
    display: flex;
    justify-content: end;
    padding: 0 24px 12px;
  }
  iframe {
    border: 0;
    width: 100%;
    flex: 1;
    min-height: 300px;
  }
  .sources {
    font-family: var(--font-mixed);
    padding: 10px 20px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--muted-foreground);
    overflow-wrap: anywhere;
    max-height: 25%;
    overflow: auto;
  }
  .sources summary {
    cursor: pointer;
  }
</style>
