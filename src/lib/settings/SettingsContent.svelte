<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Settings, BookOpen, GraduationCap, Trash2 } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Checkbox } from "$lib/components/ui/checkbox";
  import { loadEmbedSettings } from "$lib/dictionary/embed-settings";
  import {
    dictionaryPacks,
    removeDictionaryPack,
    type DictionaryProvider,
    type InstalledPack,
  } from "$lib/dictionary/lookup";
  import { DICTIONARY_PACK_CATALOG } from "$lib/dictionary/pack-catalog";
  import GeneralSettings from "./GeneralSettings.svelte";
  import EmbeddedSettings from "./EmbeddedSettings.svelte";
  import ReviewSettings from "./ReviewSettings.svelte";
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
  let installedPacks = $state<InstalledPack[]>([]);
  async function loadInstalledPacks() {
    try {
      const reply = await dictionaryPacks();
      if (reply.ok && reply.data) installedPacks = reply.data;
    } catch {
      // Ignore failures silently: the list just stays as-is (empty on first load).
    }
  }
  function providerLabel(id: string) {
    if (id === "offline") return "KRDict (한국어기초사전)";
    if (id.startsWith("offline:")) {
      const packId = id.slice("offline:".length);
      const catalogEntry = DICTIONARY_PACK_CATALOG.find((entry) => entry.id === packId);
      if (catalogEntry) return catalogEntry.name;
      const suffix = packId.replace(/-/g, " ");
      return suffix.charAt(0).toUpperCase() + suffix.slice(1);
    }
    return id;
  }
  function providerDetail(id: string) {
    if (id === "offline") return model.builtIn ? `${model.builtIn.version} snapshot` : "Built-in";
    if (id.startsWith("offline:")) {
      const packId = id.slice("offline:".length);
      const installed = installedPacks.find((pack) => pack.id === packId);
      return installed?.version ? `${installed.version} snapshot` : "";
    }
    return "";
  }
  async function removePack(packId: string) {
    const providerId = `offline:${packId}` as DictionaryProvider;
    await removeDictionaryPack(packId);
    if (model.order.includes(providerId)) {
      await model.saveOrder(
        model.order.filter((entry) => entry !== providerId),
        model.enabled.filter((entry) => entry !== providerId),
      );
    }
    await loadInstalledPacks();
    await model.loadDictionary();
  }
  function toggleProvider(id: string) {
    const provider = id as DictionaryProvider;
    const nextEnabled = model.enabled.includes(provider)
      ? model.enabled.filter((entry) => entry !== provider)
      : model.order.filter((entry) => entry === provider || model.enabled.includes(entry));
    if (!nextEnabled.length) return;
    void model.saveOrder(model.order, nextEnabled);
  }
  let category = $state<string>(untrack(() => initialCategory));
  const categories = [
    { id: "general", label: "General", icon: Settings },
    { id: "review", label: "Review", icon: GraduationCap },
    { id: "dictionaries", label: "Analysis", icon: BookOpen },
  ];
  $effect(() => onBusy(model.dictionary.busy));
  onMount(() => {
    const unsubscribe = loadEmbedSettings();
    void loadInstalledPacks();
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
  <div class="category" hidden={category !== "review"}><ReviewSettings /></div>
  <div class="category" hidden={category !== "dictionaries"}>
    <section class="settings-form" data-testid="dictionary-settings" aria-label="Dictionaries">
      <h2>Dictionaries</h2>
      <div class="field">
        <ReorderableList
          items={model.order}
          itemLabel={providerLabel}
          disabled={model.dictionary.loading || model.dictionary.busy || !model.dictionary.ready}
          onReorder={(order) => void model.saveOrder(order as DictionaryProvider[], model.enabled)}
        >
          {#snippet children({ id }: { id: string; index: number; dragging: boolean })}
            {@const packId = id.startsWith("offline:") ? id.slice("offline:".length) : null}
            {@const catalogEntry = packId
              ? DICTIONARY_PACK_CATALOG.find((entry) => entry.id === packId)
              : undefined}
            <Checkbox
              label={providerLabel(id)}
              showLabel={false}
              checked={model.enabled.includes(id as DictionaryProvider)}
              disabled={!model.dictionary.ready ||
                (model.enabled.length === 1 && model.enabled.includes(id as DictionaryProvider))}
              onchange={() => toggleProvider(id)}
            />
            <span class="min-w-0 flex-1">
              <span class="block text-xs">{providerLabel(id)}</span>
              <span class="block text-micro text-muted-foreground">{providerDetail(id)}</span>
            </span>
            {#if packId && catalogEntry && installedPacks.some((pack) => pack.id === packId && !pack.bundled)}
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={model.dictionary.busy}
                aria-label="Remove download"
                title="Remove download"
                onclick={() => void removePack(packId)}
              >
                <Trash2 size={14} />
              </Button>
            {/if}
          {/snippet}
        </ReorderableList>
        <p class="hint">Dictionaries are tried in this order until one has a definition.</p>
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
    border-radius: 10px;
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
