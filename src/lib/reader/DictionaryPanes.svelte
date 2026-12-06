<script lang="ts">
  import { onDestroy } from "svelte";
  import KrdictPanel from "$lib/dictionary/KrdictPanel.svelte";
  import { embedSettings } from "$lib/dictionary/embed-settings";
  import { openExternal } from "$lib/dictionary/lookup";

  let {
    activeTab,
    active,
    editing,
    word,
    label,
    url,
    onClose,
  }: {
    activeTab: string;
    active: boolean;
    editing: boolean;
    word: string;
    label: (id: string) => string;
    url: (id: string) => string;
    onClose?: () => void;
  } = $props();

  let frames = $state<string[]>([]);
  let frameErrors = $state<Record<string, string>>({});
  let loadedFrames = $state<Record<string, string>>({});
  // Pending dismissal timers; they never drive rendering.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  $effect(() => {
    const id = activeTab;
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    if (id !== "analysis" && $embedSettings.enabled.includes(id) && !frames.includes(id)) {
      frames = [...frames, id];
    }
    for (const key of frames) {
      if (key === id) continue;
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
  });
  onDestroy(() => {
    for (const timer of timers.values()) clearTimeout(timer);
  });
</script>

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
        {word}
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

<style>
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
</style>
