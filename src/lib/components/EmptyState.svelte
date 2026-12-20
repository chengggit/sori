<script lang="ts">
  import type { Snippet } from "svelte";
  import { normalizeDisplayText } from "$lib/text";

  let {
    title,
    description,
    icon,
    children,
  }: {
    title: string;
    description: string;
    icon: Snippet;
    children?: Snippet;
  } = $props();
</script>

<div class="empty-state" role="status">
  {@render icon()}
  <h2 class="type-content-card-title">{normalizeDisplayText(title)}</h2>
  <p class="type-meta">{description}</p>
  {@render children?.()}
</div>

<style>
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 12px;
    min-height: 288px;
    padding: 24px;
    color: var(--muted-foreground);
  }
</style>
