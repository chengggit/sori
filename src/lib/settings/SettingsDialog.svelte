<script lang="ts">
  import * as Sheet from "$lib/components/ui/sheet";
  import SettingsContent from "./SettingsContent.svelte";
  import type { SettingsCategory } from "./dialog-context";
  let {
    open = $bindable(false),
    initialCategory = "general",
  }: {
    open?: boolean;
    initialCategory?: SettingsCategory;
  } = $props();
  let busy = $state(false);
  let contentMounted = $state(false);
  $effect(() => {
    if (open) contentMounted = true;
  });
</script>

<Sheet.Root
  bind:open
  onOpenChangeComplete={(value) => {
    if (!value) contentMounted = false;
  }}
>
  <Sheet.Content
    class="h-[560px] max-h-[calc(var(--app-height)-2rem)] max-w-[720px] gap-0 overflow-hidden rounded-2xl border-0 p-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    showCloseButton={!busy}
    onEscapeKeydown={(event: Event) => {
      if (busy) event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      if (busy) event.preventDefault();
    }}
  >
    <Sheet.Header class="shrink-0 border-b border-border p-5">
      <Sheet.Title class="text-lg">Settings</Sheet.Title><Sheet.Description class="sr-only">
        Appearance, reading and dictionaries.
      </Sheet.Description>
    </Sheet.Header>
    {#if contentMounted}<SettingsContent
        {initialCategory}
        onBusy={(value: boolean) => (busy = value)}
      />{/if}
  </Sheet.Content>
</Sheet.Root>
