<script lang="ts">
  import { onMount } from "svelte";
  import { platform } from "../../platform";
  import { ui } from "$lib/ui-state.svelte";
  import { Button } from "$lib/components/ui/button";
  let { word, active, onEscape }: { word: string; active: boolean; onEscape: () => void } = $props();
  const id = crypto.randomUUID();
  let host: HTMLDivElement;
  let status = $state("loading");
  let error = $state("");
  let retry = $state<() => void>(() => {});
  let syncNow = $state<((reload?: boolean) => void) | undefined>();
  $effect(() => {
    if (!syncNow) return;
    // Native views do not participate in DOM layout; follow slide, zoom and
    // dialog changes at a low rate while this tab is active.
    syncNow();
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) syncNow?.();
    }, 250);
    return () => clearInterval(timer);
  });
  onMount(() => {
    let alive = true;
    let last = "";
    let sequence = 0;
    function sync(reload = false) {
      const rect = host.getBoundingClientRect();
      const body = host.closest(".body")?.getBoundingClientRect();
      const x = Math.max(0, rect.left, body?.left ?? 0);
      const y = Math.max(0, rect.top, body?.top ?? 0);
      const right = Math.min(window.innerWidth, rect.right, body?.right ?? window.innerWidth);
      const bottom = Math.min(window.innerHeight, rect.bottom, body?.bottom ?? window.innerHeight);
      const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
      const payload = {
        id,
        word,
        zoom: ui.pageScale,
        bounds: { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) },
        visible: active && !dialog && rect.width > 0 && rect.height > 0,
        reload,
      };
      const key = JSON.stringify(payload);
      if (!reload && key === last) return;
      last = key;
      const token = ++sequence;
      void platform
        .invoke<{ status: string; error: string }>("dictionary:view", payload)
        .then((reply) => {
          if (!alive || token !== sequence) return;
          if (!reply.ok) {
            status = "error";
            error = reply.error;
          } else if (reply.data) {
            status = reply.data.status;
            error = reply.data.error;
          }
        });
    }
    retry = () => sync(true);
    syncNow = sync;
    const requestSync = () => syncNow?.();
    const observer = new ResizeObserver(requestSync);
    observer.observe(host);
    const body = host.closest(".body");
    if (body) observer.observe(body);
    window.addEventListener("resize", requestSync);
    window.addEventListener("scroll", requestSync, true);
    const stopState = platform.onEvent("dictionary-view-state", (payload) => {
      const data = (payload as { data: { id: string; status: string; error: string } }).data;
      if (data?.id === id) {
        status = data.status;
        error = data.error;
      }
    });
    const stopEscape = platform.onEvent("dictionary-view-escape", (payload) => {
      if ((payload as { data: { id: string } }).data?.id === id && active) onEscape();
    });
    function close() {
      void platform.invoke("dictionary:view", { id, close: true });
    }
    window.addEventListener("beforeunload", close);
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener("resize", requestSync);
      window.removeEventListener("scroll", requestSync, true);
      stopState();
      stopEscape();
      window.removeEventListener("beforeunload", close);
      close();
    };
  });
</script>

<div class="krdict-site" bind:this={host} data-testid="krdict-site">
  {#if status === "loading"}<p role="status">Loading KRDict…</p>
  {:else if status === "error"}<p role="alert">
      {error || "KRDict could not load. Open it in your browser."}
    </p>
    <Button variant="outline" size="sm" class="mt-3" onclick={retry}>Retry KRDict</Button>
  {/if}
</div>

<style>
  .krdict-site {
    flex: 1;
    min-height: 200px;
    position: relative;
  }
  .krdict-site p {
    padding: 0 20px;
    font-size: 13px;
    color: var(--muted-foreground);
  }
</style>
