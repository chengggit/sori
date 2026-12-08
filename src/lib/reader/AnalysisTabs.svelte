<script lang="ts">
  import { Portal } from "bits-ui";
  import { X } from "@lucide/svelte";
  import { tick } from "svelte";
  import { Button } from "$lib/components/ui/button";

  let {
    activeTab,
    enabled,
    label,
    onSelect,
    onReorder,
    onClose,
    cancelDrag = $bindable(null),
  }: {
    activeTab: string;
    enabled: string[];
    label: (id: string) => string;
    onSelect: (id: string) => void;
    onReorder: (from: string, to: string) => void;
    onClose?: () => void;
    cancelDrag?: (() => boolean) | null;
  } = $props();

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
    cancelDrag = () => {
      finishTabDrag(true);
      return true;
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
    cancelDrag = null;
    if (!cancel && drag && drag.from !== drag.to) onReorder(drag.id, drag.positions[drag.to].id);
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
    const ids = ["analysis", ...enabled];
    const index = ids.indexOf(id);
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? ids[0]
        : event.key === "End"
          ? ids.at(-1)!
          : ids[(index + (event.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
    onSelect(next);
    await tick();
    document.getElementById(`analysis-tab-${next}`)?.focus();
  }
</script>

<div class="tabs-row">
  <div role="tablist" aria-label="Word tools" class="tabs select-none">
    {#each ["analysis", ...enabled] as id (id)}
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
          onSelect(id);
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
    font-size: 12px;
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
    font-size: 12px;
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
</style>
