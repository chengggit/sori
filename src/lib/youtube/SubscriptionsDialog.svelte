<script lang="ts">
  import * as Sheet from "$lib/components/ui/sheet";
  import SubscriptionsContent from "./SubscriptionsContent.svelte";
  import type { Subscriptions } from "./subscriptions.svelte";
  let {
    open = $bindable(false),
    model,
    onClose = () => {},
  }: { open?: boolean; model: Subscriptions; onClose?: () => void } = $props();
</script>

<Sheet.Root
  bind:open
  onOpenChange={(value) => {
    if (!value) onClose();
  }}
>
  <Sheet.Content
    class="w-[560px] max-w-[calc(100vw-32px)] gap-0 rounded-2xl border-transparent pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
  >
    <Sheet.Header class="p-6 pb-4">
      <Sheet.Title>Subscriptions</Sheet.Title><Sheet.Description>
        Add YouTube channels to build your feed.
      </Sheet.Description>
    </Sheet.Header>
    <SubscriptionsContent {model} active={open} />
  </Sheet.Content>
</Sheet.Root>
