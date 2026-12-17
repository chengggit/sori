<script lang="ts">
  import { MoreVertical, Plus } from "@lucide/svelte";
  import { Popover } from "bits-ui";
  import { Button } from "$lib/components/ui/button";
  import TextTranscript from "./TextTranscript.svelte";
  import TimedTranscript from "./TimedTranscript.svelte";
  import type { WatchSession } from "./session.svelte";
  import type { WordSource } from "$lib/analysis/state.svelte";
  import type { TokenBlock } from "$lib/reader/tokens";
  import { normalizeDisplayText } from "$lib/text";

  let {
    session,
    youtubeId,
    seconds,
    source,
    menuOpen,
    onSeek,
    onAnalyze,
    onOpenSettings,
  }: {
    session: WatchSession;
    youtubeId: string;
    seconds: number;
    source: WordSource;
    menuOpen: boolean;
    onSeek: (seconds: number) => void;
    onAnalyze: (block: TokenBlock, context: string) => void;
    onOpenSettings: () => void;
  } = $props();
  let optionsOpen = $state(false);
</script>

<section class="transcript-card" aria-label="Transcript">
  <header class="transcript-header">
    <h2>Transcript</h2>
    <div class="ml-auto flex items-center gap-2">
      {#if session.text.content}
        <Button variant="ghost" size="sm" onclick={() => (session.showingText = !session.showingText)}>
          {session.showingText ? "Show subtitles" : "Show text"}
        </Button>
        <Popover.Root bind:open={optionsOpen}>
          <Popover.Trigger
            class="rounded-md p-2 hover:bg-neutral-hover"
            aria-label="Transcript options"
          >
            <MoreVertical size={16} />
          </Popover.Trigger><Popover.Portal>
            <Popover.Content side="bottom" align="end" class="transcript-options">
              <button
                type="button"
                onclick={() => {
                  optionsOpen = false;
                  void session.attachText();
                }}
              >
                Replace transcript (.txt)
              </button><button
                type="button"
                onclick={() => {
                  optionsOpen = false;
                  void session.removeText();
                }}
              >
                Remove transcript
              </button>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      {:else}<Button
          variant="outline"
          size="sm"
          disabled={session.importing}
          onclick={() => void session.attachText()}
        >
          <Plus size={14} /> Add transcript
        </Button>{/if}
    </div>
  </header>
  {#if session.showingText && session.text.title}<p class="transcript-name">
      {normalizeDisplayText(session.text.title)}
    </p>{/if}
  {#if session.transcriptError}<p class="px-6 pb-3 text-sm text-destructive" role="alert">
      {session.transcriptError}
    </p>{/if}
  {#if session.trackError && !menuOpen}<p class="px-6 pb-3 text-sm text-destructive" role="alert">
      {session.trackError}
    </p>{/if}
  {#if session.showingText && session.text.content}
    {#key session.text}<TextTranscript
        text={session.text}
        isCurrent={(text) => text === session.text}
        {source}
        {onAnalyze}
        onError={(message: string) => (session.transcriptError = message)}
      />{/key}
  {:else if session.primaryCues.length && session.primary !== "off"}<TimedTranscript
      cues={session.primaryCues}
      {seconds}
      {onSeek}
      {onAnalyze}
    />
  {:else}<div class="empty-transcript">
      <p>
        {session.loading || session.trackLoading
          ? "Loading subtitles…"
          : youtubeId
            ? "Choose a primary subtitle using the captions button near the bottom-right corner."
            : "Select a primary text track in CC or add an SRT or VTT file."}
      </p>
      {#if !youtubeId}<Button variant="outline" size="sm" onclick={onOpenSettings}>
          Subtitle settings
        </Button>{/if}
    </div>{/if}
</section>

<style>
  .transcript-card {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 200px;
    border: 1px solid var(--border);
    background: var(--card);
    border-radius: 12px;
    overflow: hidden;
  }
  .transcript-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 24px 12px;
    flex-wrap: wrap;
  }
  .transcript-header h2 {
    font-size: 14px;
    font-weight: 600;
  }
  .transcript-name {
    font-size: 12px;
    color: var(--muted-foreground);
    padding: 0 24px 10px;
  }
  .empty-transcript {
    padding: 12px 24px;
    display: grid;
    justify-items: start;
    gap: 12px;
    color: var(--muted-foreground);
    font-size: 14px;
  }
  :global(.transcript-options) {
    z-index: 35;
    display: grid;
    padding: 4px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 6px 25px #0002;
  }
  :global(.transcript-options button) {
    text-align: left;
    padding: 8px 12px;
    border-radius: 10px;
    font-size: 12px;
  }
  :global(.transcript-options button:hover) {
    background: var(--neutral-hover);
  }
  @media (max-width: 600px) {
    .transcript-header {
      padding-inline: 16px;
    }
  }
</style>
