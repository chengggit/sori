<script lang="ts">
  import { cn } from "$lib/utils";

  let {
    checked = $bindable(false),
    disabled = false,
    label,
    showLabel = true,
    class: className = "",
    onchange,
  }: {
    checked?: boolean;
    disabled?: boolean;
    label: string;
    showLabel?: boolean;
    class?: string;
    onchange?: () => void;
  } = $props();
</script>

<label class={cn("sori-checkbox", className)}>
  <input
    type="checkbox"
    bind:checked
    {disabled}
    aria-label={label}
    {onchange}
  />{#if showLabel}{label}{/if}
</label>

<style>
  .sori-checkbox {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: 12px;
    cursor: pointer;
  }
  .sori-checkbox input {
    appearance: none;
    display: grid;
    place-content: center;
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    margin: 0;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--card);
    cursor: pointer;
  }
  .sori-checkbox input::before {
    content: "";
    width: 9px;
    height: 5px;
    border-left: 2px solid var(--on-accent);
    border-bottom: 2px solid var(--on-accent);
    transform: translateY(-1px) rotate(-45deg) scale(0);
    transition: transform 100ms ease-out;
  }
  .sori-checkbox input:checked {
    border-color: var(--dashboard-accent);
    background: var(--dashboard-accent);
  }
  .sori-checkbox input:checked::before {
    transform: translateY(-1px) rotate(-45deg) scale(1);
  }
  .sori-checkbox:has(input:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  .sori-checkbox input:disabled {
    cursor: not-allowed;
  }
</style>
