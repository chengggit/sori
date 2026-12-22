<script lang="ts">
  import CaptionDefinition from "./CaptionDefinition.svelte";
  import TokenPassage from "$lib/reader/TokenPassage.svelte";
  import type { WordSource } from "$lib/analysis/state.svelte";
  import type { Analysis } from "$lib/reader/analysis";
  import type { TokenBlock } from "$lib/reader/tokens";
  import type { SubtitleCue } from "./subtitles";
  import { normalizeDisplayText } from "$lib/text";

  let {
    activePrimary,
    activeSecondary,
    selected,
    compact,
    selectedCaption,
    settingsOpen,
    stage,
    source,
    onToken,
    onClose,
    onExpand,
  }: {
    activePrimary: SubtitleCue[];
    activeSecondary: SubtitleCue[];
    selected: Analysis | null;
    compact: boolean;
    selectedCaption: { cue: SubtitleCue; start: number } | null;
    settingsOpen: boolean;
    stage: HTMLDivElement | undefined;
    source: WordSource;
    onToken: (cue: SubtitleCue, block: TokenBlock) => void;
    onClose: () => void;
    onExpand: () => void;
  } = $props();
  let captionHeight = $state(0);
</script>

<div
  class="captions"
  class:settings-open={settingsOpen}
  bind:clientHeight={captionHeight}
  data-testid="subtitle-overlay"
>
  {#if activePrimary.length || activeSecondary.length}
    <div class="caption-group">
      {#each activePrimary as cue, index (`${cue.start}-${index}`)}<div
          class="caption primary"
          data-testid="primary-caption"
          lang="ko"
        >
          <TokenPassage
            text={cue.text}
            start={0}
            root={stage}
            selectedStart={selectedCaption?.cue === cue ? selectedCaption.start : undefined}
            onToken={(block: TokenBlock) => onToken(cue, block)}
          />
        </div>{/each}
      {#each activeSecondary as cue, index (`${cue.start}-${index}`)}<div
          class="caption secondary"
          data-testid="secondary-caption"
        >
          {normalizeDisplayText(cue.text)}
        </div>{/each}
    </div>
  {/if}
</div>
{#if selected && compact}<div
    class="caption-popup"
    style:bottom={`calc(${captionHeight}px + var(--watch-controls-offset) + 12px)`}
  >
    <CaptionDefinition analysis={selected} {source} {onClose} {onExpand} />
  </div>{/if}

<style>
  .captions {
    position: absolute;
    bottom: var(--watch-controls-offset);
    left: 14px;
    right: 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
  }
  .captions.settings-open {
    opacity: 0;
  }
  .caption-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 100%;
    background: #000d;
    padding: 4px 12px;
    border-radius: 10px;
  }
  .caption {
    --highlight-saved: var(--highlight-saved-on-dark);
    --highlight-known: var(--highlight-known-on-dark);
    color: white;
    text-align: center;
    white-space: pre-wrap;
    line-height: 1.4;
    max-width: 100%;
    pointer-events: auto;
  }
  .primary {
    font-family: var(--font-korean);
    font-size: 20px;
  }
  .caption :global([role="button"]:hover),
  .caption :global([role="button"][aria-pressed="true"]) {
    color: #fde68a;
    text-decoration: underline dotted 2px;
    text-underline-offset: 4px;
  }
  .secondary {
    font-size: 14px;
  }
  :global(.stage:fullscreen) .caption {
    font-size: 28px;
  }
  :global(.stage:fullscreen) .secondary {
    font-size: 20px;
  }
  .caption-popup {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    z-index: 3;
  }
</style>
