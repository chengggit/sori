<script lang="ts">
  import { ChevronDown } from "@lucide/svelte";
  import { Select as SelectPrimitive } from "bits-ui";
  import type { Snippet } from "svelte";
  import { cn } from "$lib/utils";

  type SelectOption = { value: string; label: string; disabled?: boolean };

  let {
    value,
    options,
    label,
    onValueChange,
    placeholder = "",
    disabled = false,
    class: className = "",
    style = "",
    icon,
    "data-testid": dataTestId,
  }: {
    value: string;
    options: SelectOption[];
    label: string;
    onValueChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
    class?: string;
    style?: string;
    icon?: Snippet;
    "data-testid"?: string;
  } = $props();

  const selectedOption = $derived(options.find((option) => option.value === value));
</script>

<SelectPrimitive.Root
  type="single"
  {value}
  {disabled}
  items={options}
  onValueChange={(next) => onValueChange(next)}
>
  <SelectPrimitive.Trigger
    class={cn("sori-select-trigger type-label", className)}
    {style}
    {disabled}
    aria-label={label}
    data-testid={dataTestId}
  >
    {#if icon}<span class="sori-select-icon">{@render icon()}</span>{/if}
    <span class={cn("sori-select-label", !selectedOption && "type-meta")}>
      {selectedOption?.label ?? placeholder}
    </span>
    <ChevronDown size={16} class="sori-select-chevron" />
  </SelectPrimitive.Trigger>
  <SelectPrimitive.Portal
    to={document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined}
  >
    <SelectPrimitive.Content class="sori-select-content" sideOffset={6}>
      {#each options as option (option.value)}
        <SelectPrimitive.Item
          value={option.value}
          label={option.label}
          disabled={option.disabled}
          class="sori-select-item type-button"
        >
          {option.label}
        </SelectPrimitive.Item>
      {/each}
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
</SelectPrimitive.Root>

<style>
  :global(.sori-select-trigger) {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--card);
    text-align: left;
    cursor: pointer;
  }
  :global(.sori-select-trigger:focus),
  :global(.sori-select-trigger[data-state="open"]) {
    outline: none;
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  :global(.sori-select-trigger:disabled) {
    cursor: not-allowed;
    opacity: 0.5;
  }
  :global(.sori-select-icon) {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--muted-foreground);
  }
  :global(.sori-select-label) {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  :global(.sori-select-chevron) {
    flex-shrink: 0;
    color: var(--muted-foreground);
  }
  :global(.sori-select-content) {
    z-index: 50;
    width: var(--bits-select-anchor-width);
    max-height: var(--bits-select-content-available-height);
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--card);
    box-shadow: 0 8px 24px rgb(0 0 0 / 12%);
    outline: none;
  }
  :global(.sori-select-item) {
    padding: 6px 10px;
    border-radius: 10px;
    cursor: pointer;
    outline: none;
  }
  :global(.sori-select-item[data-highlighted]) {
    background: var(--neutral-hover);
  }
  :global(.sori-select-item[data-disabled]) {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
