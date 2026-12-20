<script lang="ts">
  import { Captions } from "@lucide/svelte";
  import { Popover } from "bits-ui";
  import { Button } from "$lib/components/ui/button";
  import { Checkbox } from "$lib/components/ui/checkbox";
  import { Select } from "$lib/components/ui/select";
  import type { WatchSession } from "./session.svelte";

  let {
    session,
    youtube,
    open = $bindable(false),
    captionsVisible = $bindable(true),
  }: {
    session: WatchSession;
    youtube: boolean;
    open?: boolean;
    captionsVisible?: boolean;
  } = $props();
</script>

<Popover.Root bind:open>
  <Popover.Trigger
    class={youtube ? "youtube-captions-button" : "player-button cc"}
    aria-label={youtube ? "Subtitle settings" : "Subtitle and audio settings"}
  >
    {#if youtube}<Captions size={22} strokeWidth={1.8} />{:else}CC{/if}
  </Popover.Trigger><Popover.Content
    side="top"
    align="end"
    sideOffset={12}
    class="track-menu"
    data-testid="track-menu"
    onInteractOutside={(event) => {
      const detail = (
        event as unknown as CustomEvent<{
          originalEvent?: { target?: EventTarget | null };
        }>
      ).detail;
      const target = (detail?.originalEvent?.target ?? event.target) as Element | null;
      if (target?.closest?.(".sori-select-content")) event.preventDefault();
    }}
  >
    <div class="track-field">
      <span class="type-label">Primary subtitle</span>
      <Select
        label="Primary subtitle track"
        value={session.primary}
        options={session.options}
        onValueChange={(value: string) => void session.selectTrack("primary", value)}
      />
    </div>
    <div class="track-field">
      <span class="type-label">Secondary subtitle</span>
      <Select
        label="Secondary subtitle track"
        value={session.secondary}
        options={session.options}
        onValueChange={(value: string) => void session.selectTrack("secondary", value)}
      />
    </div>
    <Checkbox label="Show subtitles" bind:checked={captionsVisible} />
    {#if !youtube}
      <Button
        variant="outline"
        size="sm"
        class="w-full"
        disabled={session.importing}
        onclick={() => void session.attachSubtitles()}
        data-testid="attach-subtitles"
      >
        Add subtitle files
      </Button>
    {/if}
    {#if youtube && session.captionsError}<p role="alert" class="type-meta text-destructive">
        {session.captionsError}
      </p>
      <Button
        variant="outline"
        size="sm"
        disabled={session.trackLoading}
        onclick={() => void session.loadCaptionTracks()}
      >
        Retry caption list
      </Button>
    {/if}
    {#if session.trackLoading}<p role="status" class="type-meta text-foreground">
        Loading subtitles…
      </p>{/if}
    {#if session.trackError}<p role="alert" class="type-meta text-destructive">
        {session.trackError}
      </p>{/if}
  </Popover.Content>
</Popover.Root>

<style>
  :global(.track-menu) {
    width: 300px;
    max-width: calc(100vw - 32px);
    padding: 14px;
    background: var(--card);
    color: var(--foreground);
    border: 1px solid var(--border);
    border-radius: 12px;
    z-index: 35;
    box-shadow: 0 6px 25px #0002;
    display: grid;
    gap: 12px;
  }
  :global(.track-menu .track-field > span) {
    color: var(--foreground);
  }
  :global(.track-menu .track-field) {
    display: grid;
    gap: 8px;
    color: var(--muted-foreground);
  }
  :global(.cc) {
    font-size: 12px;
    font-weight: 600;
  }
</style>
