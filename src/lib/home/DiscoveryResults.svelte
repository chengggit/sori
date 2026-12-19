<script lang="ts">
  import { onMount, tick } from "svelte";
  import VideoGrid from "$lib/youtube/VideoGrid.svelte";
  import { Button } from "$lib/components/ui/button";
  import type { Discovery } from "./discovery.svelte";
  let { discovery, excludeId }: { discovery: Discovery; excludeId?: string } = $props();
  let host: HTMLDivElement;
  let footer: HTMLDivElement;
  let columns = $state(3);
  let minimumVisible = $state(0);
  let scroller: HTMLElement | null = null;
  let active = true;
  const eligible = $derived(discovery.videos.filter((video) => video.id !== excludeId));
  const videos = $derived(
    discovery.hasMore && !discovery.error
      ? eligible.slice(0, Math.max(minimumVisible, Math.floor(eligible.length / columns) * columns))
      : eligible,
  );
  $effect(() => {
    if (discovery.loading) minimumVisible = 0;
    else if (discovery.error) minimumVisible = eligible.length;
  });
  function more() {
    if (!active || discovery.loading || discovery.loadingMore || discovery.error || !discovery.hasMore)
      return;
    if (!scroller || !footer) return;
    const nearEnd = footer.getBoundingClientRect().top < scroller.getBoundingClientRect().bottom + 240;
    if (
      nearEnd &&
      (scroller.scrollTop > 0 || scroller.scrollHeight <= scroller.clientHeight || videos.length === 0)
    )
      void discovery.load(discovery.query, true);
  }
  $effect(() => {
    // Recheck after each page, including pages consisting only of filtered/duplicate videos.
    void eligible.length;
    void discovery.loading;
    void discovery.loadingMore;
    void discovery.hasMore;
    void columns;
    void tick().then(more);
  });
  onMount(() => {
    scroller = document.querySelector('[data-testid="page-content"]');
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      // Grid updates can change the observed height. Defer writes until the next
      // frame rather than scheduling another layout inside resize delivery.
      frame = requestAnimationFrame(() => {
        const grid = host.querySelector(".video-grid");
        if (grid) columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(" ").length);
        more();
      });
    });
    observer.observe(host);
    scroller?.addEventListener("scroll", more, { passive: true });
    return () => {
      active = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
      scroller?.removeEventListener("scroll", more);
    };
  });
</script>

<div bind:this={host} class="results">
  <VideoGrid {videos} />
  <div bind:this={footer} class="pagination" data-testid="discovery-pagination">
    {#if discovery.loadingMore}<p role="status" class="type-meta">Loading more videos…</p>{/if}
    {#if discovery.error && discovery.videos.length}
      <p role="alert" class="type-meta text-destructive">{discovery.error}</p>
      <Button
        variant="outline"
        size="sm"
        class="text-foreground"
        onclick={() =>
          discovery.hasMore ? discovery.load(discovery.query, true) : discovery.refresh()}
      >
        Retry
      </Button>
    {/if}
  </div>
</div>

<style>
  .results {
    /* Appending must not anchor the viewport to the moving pagination footer. */
    overflow-anchor: none;
  }
  .pagination {
    min-height: 32px;
    margin-top: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
</style>
