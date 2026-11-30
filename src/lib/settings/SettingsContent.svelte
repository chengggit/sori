<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Settings, BookOpen, Link } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Select } from "$lib/components/ui/select";
  import { loadEmbedSettings } from "$lib/dictionary/embed-settings";
  import type { DictionaryProvider } from "$lib/dictionary/lookup";
  import GeneralSettings from "./GeneralSettings.svelte";
  import EmbeddedSettings from "./EmbeddedSettings.svelte";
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
  let providerChoice = $state(model.provider);
  const showKrdictFields = $derived(providerChoice === "krdict");
  $effect(() => {
    providerChoice = model.provider;
  });
  function chooseProvider(value: DictionaryProvider) {
    providerChoice = value;
    if (value === "krdict" && !model.hasKrdictKey) {
      model.dictionary.error = "";
      model.dictionary.message = "";
      return;
    }
    void model.chooseProvider(value).then(() => {
      providerChoice = model.provider;
    });
  }
  function commitKrdictKey() {
    if (model.dictionary.busy || !model.dictionary.ready) return;
    void model.commitKrdict(providerChoice === "krdict");
  }
  function commitYoutubeKey() {
    if (model.youtube.busy || !model.youtube.ready) return;
    void model.commitYoutube();
  }
  let category = $state<string>(untrack(() => initialCategory));
  const categories = [
    { id: "general", label: "General", icon: Settings },
    { id: "dictionaries", label: "Dictionaries", icon: BookOpen },
    { id: "connections", label: "Connections", icon: Link },
  ];
  $effect(() => onBusy(model.dictionary.busy || model.youtube.busy));
  onMount(() => {
    const unsubscribe = loadEmbedSettings();
    void model.loadDictionary();
    void model.loadYoutube();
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
        <Select
          label="Analysis provider"
          value={providerChoice}
          options={[
            { value: "wiktionary", label: "Wiktionary" },
            { value: "krdict", label: "KRDict" },
          ]}
          disabled={model.dictionary.loading || model.dictionary.busy || !model.dictionary.ready}
          onValueChange={(value) => chooseProvider(value as DictionaryProvider)}
        />
        <p class="hint">
          Analysis and quick lookups. Falls back to Wiktionary if KRDict has no definitions.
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
            placeholder="Paste your 32-character KRDict key"
            bind:value={model.krdictKey}
            disabled={model.dictionary.loading || model.dictionary.busy || !model.dictionary.ready}
            onkeydown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitKrdictKey();
              }
            }}
            onblur={commitKrdictKey}
          />
        </div>
      {/if}
      {#if model.dictionary.error}<p role="alert" class="settings-error">
          {model.dictionary.error}
        </p>{/if}
      {#if model.dictionary.message}<p role="status" class="hint">{model.dictionary.message}</p>{/if}
    </section>
    <EmbeddedSettings />
  </div>
  <div class="category" hidden={category !== "connections"}>
    <section class="settings-form" data-testid="youtube-settings" aria-label="YouTube connection">
      <h2>YouTube API key</h2>
      <p class="hint">Add your YouTube Data API key to enable Home and Explore discovery.</p>
      {#if model.youtube.loading}<p role="status" class="hint">
          Loading YouTube settings…
        </p>{:else if !model.youtube.ready}<Button
          variant="outline"
          size="sm"
          onclick={() => void model.loadYoutube()}
        >
          Retry YouTube settings
        </Button>{/if}
      <div class="field">
        <Input
          type="password"
          aria-label="YouTube API key"
          autocomplete="off"
          spellcheck={false}
          placeholder={model.hasYoutubeKey && !model.hasYoutubeSavedKey
            ? "Using the environment API key"
            : "Paste your YouTube Data API key"}
          bind:value={model.youtubeKey}
          disabled={model.youtube.loading || model.youtube.busy || !model.youtube.ready}
          onkeydown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitYoutubeKey();
            }
          }}
          onblur={commitYoutubeKey}
        />
      </div>
      {#if model.youtube.error}<p role="alert" class="settings-error">{model.youtube.error}</p>{/if}
      {#if model.youtube.message}<p role="status" class="hint">{model.youtube.message}</p>{/if}
      <p class="hint">An API key isn't needed for transcript fetching or opening YouTube links.</p>
    </section>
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
    font-size: 13px;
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
    font-weight: 500;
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
  :global(.settings-form h3),
  :global(.settings-form legend) {
    font-size: 14px;
    font-weight: 600;
  }
  :global(.settings-form legend) {
    margin-bottom: 8px;
  }
  :global(.settings-form .hint) {
    font-size: 12px;
    color: var(--muted-foreground);
    line-height: 1.6;
    font-weight: 400;
  }
  .settings-error {
    color: var(--destructive);
    font-size: 13px;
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
