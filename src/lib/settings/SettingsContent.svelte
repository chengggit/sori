<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Settings, BookOpen } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Checkbox } from "$lib/components/ui/checkbox";
  import { Input } from "$lib/components/ui/input";
  import { loadEmbedSettings } from "$lib/dictionary/embed-settings";
  import type { DictionaryProvider } from "$lib/dictionary/lookup";
  import GeneralSettings from "./GeneralSettings.svelte";
  import EmbeddedSettings from "./EmbeddedSettings.svelte";
  import ReorderableList from "./ReorderableList.svelte";
  import { SettingsModel } from "./state.svelte";
  import type { SettingsCategory } from "./dialog-context";
  let {
    onBusy = () => {},
    initialCategory = "general",
  }: {
    onBusy?: (busy: boolean) => void;
    initialCategory?: SettingsCategory;
  } = $props();
  const model = new SettingsModel();
  const showKrdictFields = $derived(model.enabled.includes("krdict"));
  function providerLabel(id: string) {
    if (id === "offline") return "Basic Korean Dictionary (built-in)";
    if (id === "wiktionary") return "Wiktionary";
    if (id === "krdict") return "KRDict";
    if (id.startsWith("offline:")) {
      const suffix = id.slice("offline:".length).replace(/-/g, " ");
      return suffix.charAt(0).toUpperCase() + suffix.slice(1);
    }
    return id;
  }
  function providerDetail(id: string) {
    if (id === "offline")
      return model.builtIn
        ? `Offline · ${model.builtIn.entries.toLocaleString()} entries · ${model.builtIn.version} snapshot`
        : "Offline";
    if (id === "wiktionary") return "Online";
    if (id === "krdict")
      return model.hasKrdictKey ? "Online · API key saved" : "Online · add a key to use";
    if (id.startsWith("offline:")) return "Offline download";
    return "";
  }
  function toggleProvider(id: string) {
    const provider = id as DictionaryProvider;
    const nextEnabled = model.enabled.includes(provider)
      ? model.enabled.filter((entry) => entry !== provider)
      : model.order.filter((entry) => entry === provider || model.enabled.includes(entry));
    if (!nextEnabled.length) return;
    void model.saveOrder(model.order, nextEnabled);
  }
  // The saved key never reaches the renderer, so the field shows a fixed
  // sentinel. Editing it swaps in the draft; clearing it and pressing Enter
  // removes the saved key.
  const keyMask = "•".repeat(32);
  let keyDirty = $state(false);
  const keyValue = $derived(keyDirty ? model.krdictKey : model.hasKrdictKey ? keyMask : "");
  const keyCleared = $derived(keyDirty && !model.krdictKey.trim() && model.hasKrdictKey);
  function editKrdictKey(event: Event) {
    keyDirty = true;
    model.krdictKey = (event.currentTarget as HTMLInputElement).value;
  }
  function focusKrdictKey(event: FocusEvent) {
    if (!keyDirty) (event.currentTarget as HTMLInputElement).select();
  }
  async function commitKrdictKey() {
    if (model.dictionary.busy || !model.dictionary.ready || !keyDirty) return;
    const key = model.krdictKey.trim();
    if (key) await model.commitKrdict();
    else if (model.hasKrdictKey) await model.removeKrdict();
    if (!model.dictionary.error) keyDirty = false;
  }
  function blurKrdictKey() {
    // Leaving an emptied field restores the sentinel; Enter removes the key.
    if (keyDirty && !model.krdictKey.trim()) {
      keyDirty = false;
      model.krdictKey = "";
      return;
    }
    void commitKrdictKey();
  }
  let category = $state<string>(untrack(() => initialCategory));
  const categories = [
    { id: "general", label: "General", icon: Settings },
    { id: "dictionaries", label: "Dictionaries", icon: BookOpen },
  ];
  $effect(() => onBusy(model.dictionary.busy));
  onMount(() => {
    const unsubscribe = loadEmbedSettings();
    void model.loadDictionary();
    return () => {
      model.dispose();
      unsubscribe();
    };
  });
</script>

<div class="settings-layout" data-testid="settings-content">
  <nav aria-label="Settings categories" class="select-none">
    {#each categories as { id, label, icon: Icon } (id)}
      <button
        type="button"
        aria-current={category === id ? "true" : undefined}
        onclick={() => (category = id)}
      >
        <Icon size={14} />{label}
      </button>
    {/each}
  </nav>
  <div class="category" hidden={category !== "general"}><GeneralSettings /></div>
  <div class="category" hidden={category !== "dictionaries"}>
    <section class="settings-form" data-testid="dictionary-settings" aria-label="Analysis dictionary">
      <h2>Analysis dictionary</h2>
      <div class="field">
        <span class="field-label">Analysis provider</span>
        <ReorderableList
          items={model.order}
          itemLabel={providerLabel}
          disabled={model.dictionary.loading || model.dictionary.busy || !model.dictionary.ready}
          onReorder={(order) => void model.saveOrder(order as DictionaryProvider[], model.enabled)}
        >
          {#snippet children({ id }: { id: string; index: number; dragging: boolean })}
            <Checkbox
              label={providerLabel(id)}
              showLabel={false}
              checked={model.enabled.includes(id as DictionaryProvider)}
              disabled={model.dictionary.loading ||
                model.dictionary.busy ||
                !model.dictionary.ready ||
                (model.enabled.length === 1 && model.enabled.includes(id as DictionaryProvider))}
              onchange={() => toggleProvider(id)}
            />
            <span class="min-w-0 flex-1">
              <span class="block text-sm">{providerLabel(id)}</span>
              <span class="block text-xs text-muted-foreground">{providerDetail(id)}</span>
            </span>
          {/snippet}
        </ReorderableList>
        <p class="hint">
          Sori tries dictionaries in this order until one has a definition. The built-in dictionary
          works offline.
        </p>
      </div>
      {#if model.dictionary.loading}<p role="status" class="hint">
          Loading dictionary settings…
        </p>{:else if !model.dictionary.ready}<Button
          variant="outline"
          size="sm"
          onclick={() => void model.loadDictionary()}
        >
          Retry dictionary settings
        </Button>{/if}
      {#if showKrdictFields}
        <div class="field">
          <span class="field-label">KRDict API key</span>
          <Input
            type="password"
            aria-label="KRDict API key"
            autocomplete="off"
            spellcheck={false}
            placeholder={model.hasKrdictKey
              ? "Enter a new 32-character key to replace it"
              : "Paste your 32-character KRDict key"}
            value={keyValue}
            oninput={editKrdictKey}
            onfocus={focusKrdictKey}
            disabled={model.dictionary.loading || model.dictionary.busy || !model.dictionary.ready}
            onkeydown={(event: KeyboardEvent) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void commitKrdictKey();
              }
            }}
            onblur={blurKrdictKey}
          />
          {#if model.hasKrdictKey}
            <p class="hint" data-testid="krdict-key-saved">
              {#if keyCleared}
                Press Enter to remove the saved key.
              {:else}
                A key is saved. Type a new key to replace it, or clear the field to remove it.
              {/if}
            </p>
          {/if}
        </div>
      {/if}
      {#if model.dictionary.error}<p role="alert" class="settings-error">
          {model.dictionary.error}
        </p>{/if}
      {#if model.dictionary.message}<p role="status" class="hint">{model.dictionary.message}</p>{/if}
    </section>
    <EmbeddedSettings />
  </div>
</div>

<style>
  .settings-layout {
    display: flex;
    min-height: 0;
    height: 100%;
  }
  nav {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    width: 190px;
    padding: 16px;
    gap: 4px;
    border-right: 1px solid var(--border);
  }
  nav button {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    text-align: left;
    border-radius: 8px;
    font-size: 12px;
  }
  nav button:hover {
    background: var(--neutral-hover);
  }
  nav button[aria-current] {
    background: var(--accent-soft);
    color: var(--foreground);
    font-weight: 600;
  }
  .category {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 20px;
  }
  .category[hidden] {
    display: none;
  }
  .field {
    display: grid;
    gap: 8px;
  }
  .field-label {
    font-size: 14px;
    font-weight: 600;
  }
  :global(.settings-form) {
    display: grid;
    gap: 14px;
  }
  :global(.settings-form label) {
    display: grid;
    gap: 8px;
    font-size: 14px;
  }
  :global(.settings-form h2),
  :global(.settings-form h3) {
    font-size: 14px;
    font-weight: 600;
  }
  :global(.settings-form .hint) {
    font-size: 12px;
    color: var(--muted-foreground);
    line-height: 1.6;
    font-weight: 400;
  }
  .settings-error {
    color: var(--destructive);
    font-size: 12px;
  }
  @media (max-width: 640px) {
    .settings-layout {
      flex-direction: column;
    }
    nav {
      flex-direction: row;
      width: 100%;
      border-right: 0;
      border-bottom: 1px solid var(--border);
      padding: 10px;
      gap: 2px;
    }
    nav button {
      flex: 1;
      justify-content: center;
      padding: 8px 6px;
      font-size: 12px;
      gap: 6px;
    }
    .category {
      padding: 16px;
    }
  }
</style>
