<script lang="ts">
  import { ArrowUp, ArrowDown, GripVertical, X, Plus } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { embedSettings } from "$lib/dictionary/embed-settings";
  import { embeddedProviders, validCustomEmbed } from "$lib/dictionary/embedded";
  let name = $state(""),
    customUrl = $state(""),
    error = $state(""),
    dragged = $state<string | null>(null);
  const installed = $derived([
    ...embeddedProviders.map((p) => ({ id: p.value as string, label: p.label as string })),
    ...$embedSettings.custom.map((p) => ({
      id: p.id,
      label: p.label || new URL(p.url).hostname,
    })),
  ]);
  const rows = $derived([
    ...$embedSettings.enabled,
    ...installed.map((p) => p.id).filter((id) => !$embedSettings.enabled.includes(id)),
  ]);
  function label(id: string) {
    return installed.find((p) => p.id === id)?.label ?? id;
  }
  function toggle(id: string) {
    embedSettings.update((s) => ({
      ...s,
      enabled: s.enabled.includes(id) ? s.enabled.filter((p) => p !== id) : [...s.enabled, id],
    }));
  }
  function move(id: string, to: number) {
    const enabled = [...$embedSettings.enabled],
      from = enabled.indexOf(id);
    if (from < 0 || to < 0 || to >= enabled.length) return;
    enabled.splice(from, 1);
    enabled.splice(to, 0, id);
    embedSettings.update((s) => ({ ...s, enabled }));
  }
  function add(event: SubmitEvent) {
    event.preventDefault();
    const label = name.trim(),
      url = customUrl.trim();
    if (!label) {
      error = "Enter a name for the dictionary.";
      return;
    }
    if (!validCustomEmbed(url)) {
      error = "Enter an HTTPS address without a username or password.";
      return;
    }
    if ($embedSettings.custom.some((p) => p.url === url)) {
      error = "That dictionary is already listed.";
      return;
    }
    const id = `custom-${crypto.randomUUID()}`;
    embedSettings.update((s) => ({
      enabled: [...s.enabled, id],
      custom: [...s.custom, { id, label, url }],
    }));
    name = customUrl = error = "";
  }
</script>

<section
  class="settings-form embed-settings"
  data-testid="embed-settings"
  aria-label="Embedded lookup tabs"
>
  <h3>Embedded lookup tabs</h3>
  <ul class="embed-list">
    {#each rows as id (id)}
      {@const index = $embedSettings.enabled.indexOf(id)}
      <li
        draggable={index >= 0}
        ondragstart={() => (dragged = id)}
        ondragend={() => (dragged = null)}
        ondragover={(event) => {
          if (index >= 0) event.preventDefault();
        }}
        ondrop={(event) => {
          event.preventDefault();
          if (dragged) move(dragged, index);
          dragged = null;
        }}
      >
        <label>
          <input type="checkbox" checked={index >= 0} onchange={() => toggle(id)} />{label(id)}
        </label>
        {#if id.startsWith("custom-")}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${label(id)}`}
            onclick={() =>
              embedSettings.update((s) => ({
                enabled: s.enabled.filter((p) => p !== id),
                custom: s.custom.filter((p) => p.id !== id),
              }))}
          >
            <X size={14} />
          </Button>
        {/if}
        {#if index >= 0}
          <div class="order-actions">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Move ${label(id)} up`}
              disabled={index === 0}
              onclick={() => move(id, index - 1)}
            >
              <ArrowUp size={14} />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Move ${label(id)} down`}
              disabled={index === $embedSettings.enabled.length - 1}
              onclick={() => move(id, index + 1)}
            >
              <ArrowDown size={14} />
            </Button>
          </div>
        {/if}
        <span class="drag-handle" aria-hidden="true"><GripVertical size={15} /></span>
      </li>
    {/each}
  </ul>
  <form onsubmit={add} class="add-row">
    <Input
      aria-label="Dictionary name"
      placeholder="Name"
      class="w-[120px] shrink-0"
      bind:value={name}
    />
    <Input
      aria-label="Custom lookup URL"
      placeholder={"HTTPS URL with {word}"}
      bind:value={customUrl}
    />
    <Button
      type="submit"
      variant="outline"
      size="icon"
      aria-label="Add tab"
      disabled={!name.trim() || !customUrl.trim()}
    >
      <Plus size={15} />
    </Button>
  </form>
  {#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}
  <p class="hint">Use {"{word}"} for the selected word. HTTPS URLs are supported.</p>
</section>

<style>
  .embed-settings {
    margin-top: 24px;
  }
  .embed-settings .embed-list {
    display: grid;
    gap: 2px;
  }
  .embed-settings .embed-list li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 0;
    min-width: 0;
  }
  .embed-settings .embed-list li[draggable="true"] {
    cursor: grab;
  }
  .embed-settings .embed-list label {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 13px;
    cursor: pointer;
  }
  .embed-settings input[type="checkbox"] {
    flex-shrink: 0;
    accent-color: var(--dashboard-accent);
    width: 16px;
    height: 16px;
  }
  .drag-handle {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--muted-foreground);
    cursor: grab;
  }
  .order-actions {
    display: flex;
    gap: 2px;
    opacity: 0;
  }
  .embed-list li:hover .order-actions,
  .embed-list li:focus-within .order-actions {
    opacity: 1;
  }
  .add-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
</style>
