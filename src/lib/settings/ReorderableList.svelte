<script lang="ts">
  import { GripVertical } from "@lucide/svelte";
  import type { Snippet } from "svelte";

  let {
    items,
    itemLabel,
    onReorder,
    disabled = false,
    children,
  }: {
    items: string[];
    itemLabel: (id: string) => string;
    onReorder: (items: string[]) => void;
    disabled?: boolean;
    children: Snippet<[{ id: string; index: number; dragging: boolean }]>;
  } = $props();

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

  function move(id: string, to: number) {
    if (disabled) return;
    const order = [...items],
      from = order.indexOf(id);
    if (from < 0 || to < 0 || to >= order.length) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    onReorder(order);
  }
  function startDrag(event: PointerEvent, id: string, index: number) {
    if (
      disabled ||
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
    drag.to = Math.max(0, Math.min(items.length - 1, drag.from + Math.round(drag.offset / drag.step)));
  }
  function endDrag() {
    if (!drag) return;
    if (drag.to !== drag.from) move(drag.id, drag.to);
    drag = null;
  }
  function rowTransform(id: string) {
    if (!drag) return "";
    if (id === drag.id) return `translateY(${drag.offset}px) scale(1.02)`;
    const index = items.indexOf(id);
    if (index === drag.to && drag.to !== drag.from) {
      return `translateY(${drag.to > drag.from ? -drag.step : drag.step}px)`;
    }
    return "";
  }
  function handleKeydown(event: KeyboardEvent, id: string, index: number) {
    if (disabled) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      move(id, index + (event.key === "ArrowUp" ? -1 : 1));
    }
  }
</script>

<ul class="reorderable-list">
  {#if drag}
    <li
      class="drag-placeholder"
      aria-hidden="true"
      style:height={`${drag.rowHeight}px`}
      style:transform={`translateY(${drag.from * drag.step}px)`}
    ></li>
  {/if}
  {#each items as id, index (id)}
    <li
      class={{ "is-dragging": drag?.id === id }}
      style:transform={rowTransform(id)}
      onpointerdown={(event) => startDrag(event, id, index)}
      onpointermove={moveDrag}
      onpointerup={endDrag}
      onpointercancel={() => (drag = null)}
      onlostpointercapture={() => (drag = null)}
    >
      {@render children({ id, index, dragging: drag?.id === id })}
      <span
        class="drag-handle"
        role="button"
        tabindex="0"
        aria-label={`Reorder ${itemLabel(id)}`}
        title="Drag or use the Up and Down arrow keys to reorder"
        onkeydown={(event) => handleKeydown(event, id, index)}
      >
        <GripVertical size={15} />
      </span>
    </li>
  {/each}
</ul>

<style>
  .reorderable-list {
    display: grid;
    gap: 2px;
    position: relative;
  }
  .reorderable-list li {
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
  .reorderable-list li.is-dragging {
    cursor: grabbing;
    z-index: 2;
    border-radius: 8px;
    background: var(--card);
    box-shadow:
      0 0 0 1px var(--border),
      0 10px 24px rgb(0 0 0 / 22%);
    transition: none;
  }
  .reorderable-list .drag-placeholder {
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
  .reorderable-list :global(button) {
    cursor: pointer;
  }
  .drag-handle:active {
    cursor: grabbing;
  }
</style>
