<script lang="ts">
  import { X, Plus } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Checkbox } from "$lib/components/ui/checkbox";
  import { Input } from "$lib/components/ui/input";
  import { embedSettings } from "$lib/dictionary/embed-settings";
  import { embeddedProviders, validCustomEmbed } from "$lib/dictionary/embedded";
  import ReorderableList from "./ReorderableList.svelte";
  let name = $state(""),
    customUrl = $state(""),
    error = $state("");
  const installed = $derived([
    ...embeddedProviders.map((p) => ({ id: p.value, label: p.label })),
    ...$embedSettings.custom.map((p) => ({
      id: p.id,
      label: p.label || new URL(p.url).hostname,
    })),
  ]);
  const rows = $derived($embedSettings.order);
  function label(id: string) {
    return installed.find((p) => p.id === id)?.label ?? id;
  }
  function toggle(id: string) {
    embedSettings.update((s) => ({
      ...s,
      enabled: s.enabled.includes(id)
        ? s.enabled.filter((p) => p !== id)
        : s.order.filter((p) => p === id || s.enabled.includes(p)),
    }));
  }
  function reorder(order: string[]) {
    embedSettings.update((s) => ({
      ...s,
      order,
      enabled: order.filter((entry) => s.enabled.includes(entry)),
    }));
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
      ...s,
      enabled: [...s.enabled, id],
      order: [...s.order, id],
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
  <h3 class="type-content-card-title">Embedded lookup tabs</h3>
  <ReorderableList items={rows} itemLabel={label} onReorder={reorder}>
    {#snippet children({ id }: { id: string; index: number; dragging: boolean })}
      {@const enabled = $embedSettings.enabled.includes(id)}
      <Checkbox label={label(id)} checked={enabled} showLabel={false} onchange={() => toggle(id)} />
      <span class="min-w-0 flex-1 type-label break-words">{label(id)}</span>
      {#if id.startsWith("custom-")}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Remove ${label(id)}`}
          onclick={() =>
            embedSettings.update((s) => ({
              ...s,
              enabled: s.enabled.filter((p) => p !== id),
              order: s.order.filter((p) => p !== id),
              custom: s.custom.filter((p) => p.id !== id),
            }))}
        >
          <X size={14} />
        </Button>
      {/if}
    {/snippet}
  </ReorderableList>
  <form onsubmit={add} class="add-row">
    <Input
      aria-label="Dictionary name"
      placeholder="Name"
      class="w-[120px] shrink-0"
      compact
      bind:value={name}
    />
    <Input
      aria-label="Custom lookup URL"
      placeholder={"HTTPS URL with {word}"}
      compact
      bind:value={customUrl}
    />
    <Button
      type="submit"
      variant="outline"
      size="icon"
      class="bg-card dark:bg-card"
      aria-label="Add tab"
      disabled={!name.trim() || !customUrl.trim()}
    >
      <Plus size={16} />
    </Button>
  </form>
  {#if error}<p role="alert" class="type-body text-destructive">{error}</p>{/if}
  <p class="hint type-micro font-normal text-muted-foreground">
    Use {"{word}"} for the selected word. HTTPS URLs are supported.
  </p>
</section>

<style>
  .embed-settings {
    margin-top: 24px;
  }
  .add-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
</style>
