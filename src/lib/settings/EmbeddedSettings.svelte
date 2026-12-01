<script lang="ts">
  import { GripVertical, X, Plus } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Checkbox } from "$lib/components/ui/checkbox";
  import { Input } from "$lib/components/ui/input";
  import { embedSettings } from "$lib/dictionary/embed-settings";
  import { embeddedProviders, validCustomEmbed } from "$lib/dictionary/embedded";
  let name = $state(""),
    customUrl = $state(""),
    error = $state("");
  const installed = $derived([
    ...embeddedProviders.map((p) => ({ id: p.value as string, label: p.label as string })),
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
  function move(id: string, to: number) {
    const order = [...$embedSettings.order],
      from = order.indexOf(id);
    if (from < 0 || to < 0 || to >= order.length) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    embedSettings.update((s) => ({
      ...s,
      order,
      enabled: order.filter((entry) => s.enabled.includes(entry)),
    }));
  }
  type Drag = {
    id: string;
    from: number;
    to: number;
    offset: number;
    startY: number;
    rowHeight: number;
    step: number;
  };
  let drag = $state<Drag | null>(null);
  function startDrag(event: PointerEvent, id: string, index: number) {
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      (event.target instanceof Element && event.target.closest("input, label, button"))
    )
      return;
    const handle = event.currentTarget as HTMLElement,
      row = handle.closest("li");
    if (!row) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const rowHeight = row.getBoundingClientRect().height;
    drag = {
      id,
      from: index,
      to: index,
      offset: 0,
      startY: event.clientY,
      rowHeight,
      step: rowHeight + 2,
    };
  }
  function moveDrag(event: PointerEvent) {
    if (!drag) return;
    drag.offset = event.clientY - drag.startY;
    drag.to = Math.max(
      0,
      Math.min($embedSettings.order.length - 1, drag.from + Math.round(drag.offset / drag.step)),
    );
  }
  function endDrag() {
    if (!drag) return;
    if (drag.to !== drag.from) move(drag.id, drag.to);
    drag = null;
  }
  function rowTransform(id: string) {
    if (!drag) return "";
    if (id === drag.id) return `translateY(${drag.offset}px) scale(1.02)`;
    const index = $embedSettings.order.indexOf(id);
    if (index === drag.to && drag.to !== drag.from) {
      return `translateY(${drag.to > drag.from ? -drag.step : drag.step}px)`;
    }
    return "";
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
  <h3>Embedded lookup tabs</h3>
  <ul class="embed-list">
    {#if drag}
      <li
        class="drag-placeholder"
        aria-hidden="true"
        style:height={`${drag.rowHeight}px`}
        style:transform={`translateY(${drag.from * drag.step}px)`}
      ></li>
    {/if}
    {#each rows as id (id)}
      {@const index = $embedSettings.order.indexOf(id)}
      {@const enabled = $embedSettings.enabled.includes(id)}
      <li
        class:is-dragging={drag?.id === id}
        style:transform={rowTransform(id)}
        onpointerdown={(event) => startDrag(event, id, index)}
        onpointermove={moveDrag}
        onpointerup={endDrag}
        onpointercancel={() => (drag = null)}
        onlostpointercapture={() => (drag = null)}
      >
        <Checkbox label={label(id)} checked={enabled} showLabel={false} onchange={() => toggle(id)} />
        <span class="min-w-0 flex-1 break-words text-[13px]">{label(id)}</span>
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
        <span
          class="drag-handle"
          role="button"
          tabindex="0"
          aria-label={`Reorder ${label(id)}`}
          title="Drag or use the Up and Down arrow keys to reorder"
          onkeydown={(event) => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              move(id, index + (event.key === "ArrowUp" ? -1 : 1));
            }
          }}
        >
          <GripVertical size={15} />
        </span>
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
      class="bg-card dark:bg-card"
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
    position: relative;
  }
  .embed-settings .embed-list li {
    user-select: none;
    touch-action: none;
    cursor: grab;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 0;
    min-width: 0;
    position: relative;
    transition: transform 140ms ease-out;
  }
  .embed-list li.is-dragging {
    cursor: grabbing;
    z-index: 2;
    border-radius: 8px;
    background: var(--card);
    box-shadow:
      0 0 0 1px var(--border),
      0 10px 24px rgb(0 0 0 / 22%);
    transition: none;
  }
  .embed-settings .embed-list .drag-placeholder {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    z-index: 0;
    border-radius: 8px;
    background: var(--neutral-hover);
    box-shadow: inset 0 0 0 1px var(--border);
    pointer-events: none;
  }
  .drag-handle {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--muted-foreground);
    cursor: grab;
  }
  .embed-list :global(button) {
    cursor: pointer;
  }
  .drag-handle:active {
    cursor: grabbing;
  }
  .add-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
</style>
