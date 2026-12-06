<script lang="ts">
  let { url, title, size = 40 }: { url?: string; title: string; size?: number } = $props();
  let failed = $state(false);
  $effect(() => {
    // Re-read the URL so a changed avatar resets the fallback.
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    url;
    failed = false;
  });
</script>

<span
  style:width={`${size}px`}
  style:height={`${size}px`}
  style:font-size={`${size * 0.4}px`}
  class="channel-avatar"
  aria-hidden="true"
>
  {#if url && !failed}<img
      src={url}
      alt=""
      referrerpolicy="no-referrer"
      onerror={() => (failed = true)}
    />
  {:else}<span>{Array.from(title.trim().normalize("NFC"))[0]?.toLocaleUpperCase() ?? "?"}</span>{/if}
</span>

<style>
  .channel-avatar {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    overflow: hidden;
    background: var(--chip);
    color: var(--dashboard-accent);
    font-size: 16px;
    font-weight: 500;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
