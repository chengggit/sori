<script lang="ts">
  import type { VideoDisplayDetails } from "./commands";
  import { postedLabel, viewLabel } from "./video-stats";
  let { details }: { details: VideoDisplayDetails | null } = $props();
  const views = $derived(viewLabel(details?.viewCount));
  const posted = $derived(postedLabel(details?.publishedAt));
  const absolute = $derived(Number.isFinite(Date.parse(details?.publishedAt ?? "")));
</script>

{#if views || posted}
  <div
    class="flex shrink-0 items-center gap-x-1"
    data-testid="video-stats"
  >
    {#if views}<span class="whitespace-nowrap type-meta">{views}</span>{/if}
    {#if views && posted}<span aria-hidden="true" class="type-meta">·</span>{/if}
    {#if posted}
      <time
        class="whitespace-nowrap type-meta"
        datetime={absolute ? (details?.publishedAt ?? undefined) : undefined}
        title={absolute ? new Date(details!.publishedAt!).toLocaleString() : undefined}
      >
        {posted}
      </time>
    {/if}
  </div>
{/if}
