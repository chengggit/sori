import { vocabularyLexicon } from "$lib/library/commands";
import type { KoreanToken } from "$lib/nlp/tokenization";
import { platform } from "../../platform";
import { ui } from "$lib/ui-state.svelte";
import {
  buildHighlightIndex,
  highlightTier,
  type HighlightIndex,
  type HighlightTier,
} from "./highlighting";

/** Shared saved-word lexicon for marking words across readers and transcripts. */
class WordHighlightsModel {
  index = $state.raw<HighlightIndex>(new Map());
  private active = false;
  private refreshing = false;
  private dirty = false;
  private generation = 0;

  start() {
    if (this.active) return () => {};
    this.active = true;
    this.refreshing = false;
    this.dirty = false;
    this.schedule();
    const unsubscribe = platform.onEvent("library-changed", () => this.schedule());
    return () => {
      this.active = false;
      this.generation++;
      this.refreshing = false;
      this.dirty = false;
      unsubscribe();
    };
  }

  tier(text: string, morphemes: KoreanToken[]): HighlightTier | null {
    if (!ui.highlightWords) return null;
    return highlightTier(text, morphemes, this.index);
  }

  private schedule() {
    if (this.refreshing) {
      this.dirty = true;
      return;
    }
    void this.load();
  }

  private async load() {
    this.refreshing = true;
    const generation = ++this.generation;
    try {
      const reply = await vocabularyLexicon();
      if (!this.active || generation !== this.generation) return;
      if (reply.ok) this.index = buildHighlightIndex(reply.data ?? []);
    } finally {
      if (this.active && generation === this.generation) {
        this.refreshing = false;
        if (this.dirty) {
          this.dirty = false;
          void this.load();
        }
      }
    }
  }
}

export const wordHighlights = new WordHighlightsModel();
