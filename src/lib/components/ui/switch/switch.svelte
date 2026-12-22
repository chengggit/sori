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

<label class={cn("sori-switch type-label", className)}>
  {#if showLabel}<span>{label}</span>{/if}
  <input type="checkbox" role="switch" bind:checked {disabled} aria-label={label} {onchange} />
</label>

<style>
  .sori-switch {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
    cursor: pointer;
  }
  .sori-switch span {
    min-width: 0;
  }
  .sori-switch input {
    appearance: none;
    position: relative;
    flex-shrink: 0;
    width: 40px;
    height: 24px;
    margin: 0;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--control);
    cursor: pointer;
    transition:
      background 150ms ease,
      border-color 150ms ease;
  }
  .sori-switch input::before {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: var(--foreground);
    transition:
      transform 150ms ease,
      background 150ms ease;
  }
  .sori-switch input:checked {
    border-color: var(--dashboard-accent);
    background: var(--dashboard-accent);
  }
  .sori-switch input:checked::before {
    background: var(--on-accent);
    transform: translateX(16px);
  }
  .sori-switch input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .sori-switch:has(input:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  .sori-switch input:disabled {
    cursor: not-allowed;
  }
  @media (prefers-reduced-motion: reduce) {
    .sori-switch input,
    .sori-switch input::before {
      transition: none;
    }
  }
</style>
