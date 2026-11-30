<script lang="ts">
  import type { VideoDisplayDetails } from "./commands";
  import { postedLabel, viewLabel } from "./video-stats";
  let { details }: { details: VideoDisplayDetails | null } = $props();
  const views = $derived(viewLabel(details?.viewCount));
  const posted = $derived(postedLabel(details?.publishedAt));
</script>

{#if views || posted}
  <div
    class="flex shrink-0 items-center gap-x-1 text-xs text-muted-foreground"
    data-testid="video-stats"
  >
    {#if views}<span class="whitespace-nowrap">{views}</span>{/if}
    {#if views && posted}<span aria-hidden="true">·</span>{/if}
    {#if posted}
      <time
        class="whitespace-nowrap"
        datetime={details?.publishedAt ?? undefined}
        title={new Date(details!.publishedAt!).toLocaleString()}
      >
        {posted}
      </time>
    {/if}
  </div>
{/if}
