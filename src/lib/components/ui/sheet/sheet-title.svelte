<script lang="ts">
  import { Dialog as SheetPrimitive } from "bits-ui";
  import { cn } from "$lib/utils.js";

  let {
    ref = $bindable(null),
    size = "default",
    class: className,
    ...restProps
  }: SheetPrimitive.TitleProps & { size?: "default" | "lg" } = $props();
</script>

<SheetPrimitive.Title
  bind:ref
  data-slot="sheet-title"
  data-size={size}
  class={cn(size === "lg" ? "type-title-lg" : "type-title", className)}
  {...restProps}
/>
