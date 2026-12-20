<script lang="ts">
  import { cn, type WithElementRef } from "$lib/utils";
  import type { HTMLInputAttributes, HTMLInputTypeAttribute } from "svelte/elements";

  type InputType = Exclude<HTMLInputTypeAttribute, "file">;

  type Props = WithElementRef<
    Omit<HTMLInputAttributes, "type"> &
      ({ type: "file"; files?: FileList } | { type?: InputType; files?: undefined })
  > & {
    compact?: boolean;
  };

  let {
    ref = $bindable(null),
    // $bindable() is typed by the Svelte compiler; TypeScript reports it as `any`.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    value = $bindable<string | number | undefined>(),
    type,
    files = $bindable(),
    class: className,
    compact = false,
    "data-slot": dataSlot = "input",
    ...restProps
  }: Props = $props();
  const typeClasses = $derived(compact ? "type-input-sm" : "type-body-lg md:type-body");
</script>

{#if type === "file"}
  <input
    bind:this={ref}
    data-slot={dataSlot}
    class={cn(
      `h-9 w-full min-w-0 rounded-xl border border-border bg-input px-3 py-1 ${typeClasses} transition-[color,box-shadow] outline-none select-text file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50`,
      className,
    )}
    type="file"
    bind:files
    bind:value
    {...restProps}
  />
{:else}
  <input
    bind:this={ref}
    data-slot={dataSlot}
    class={cn(
      `h-9 w-full min-w-0 rounded-xl border border-border bg-input px-3 py-1 ${typeClasses} transition-[color,box-shadow] outline-none select-text file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50`,
      className,
    )}
    {type}
    bind:value
    {...restProps}
  />
{/if}
