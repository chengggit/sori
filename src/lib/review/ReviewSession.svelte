<script lang="ts">
  import { onMount } from "svelte";
  import { ArrowLeft, BookOpen, Check, Eye } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { ReviewModel } from "./state.svelte";
  import { normalizeDisplayText } from "$lib/text";
  import { partOfSpeech } from "$lib/vocabulary/entries";
  import { formatInterval } from "./intervals";

  let {
    deckKey,
    deckName,
    onBack,
    onBrowse,
  }: {
    deckKey: string | null;
    deckName: string;
    onBack: () => void;
    onBrowse: () => void;
  } = $props();

  const model = new ReviewModel();
  onMount(() => {
    void model.loadSession(deckKey);
    return () => model.dispose();
  });

  const progress = $derived(
    model.cards.length ? (Math.min(model.index + 1, model.cards.length) / model.cards.length) * 100 : 0,
  );
  const currentIntervals = $derived(
    model.current ? (model.intervals[model.current.entry.id] ?? null) : null,
  );

  function onKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]")) {
      return;
    }
    if (event.key === " " && model.current && !model.revealed && !model.done) {
      event.preventDefault();
      model.reveal();
      return;
    }
    if (model.revealed && model.current && !model.grading) {
      if (event.code === "Digit1") void model.grade("again");
      else if (event.code === "Digit2") void model.grade("hard");
      else if (event.code === "Digit3") void model.grade("good");
      else if (event.code === "Digit4") void model.grade("easy");
    }
    if (event.code === "KeyU" && model.canUndo) void model.undo();
  }
</script>

<svelte:window onkeydown={onKeydown} />
<div class="review-page" data-testid="review-page">
  <header class="session-bar">
    <div class="session-start">
      <Button variant="ghost" size="sm" class="border-0" data-testid="review-back" onclick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />Decks
      </Button>
    </div>
    <div class="session-end">
      {#if model.canUndo}<Button
          variant="ghost"
          size="sm"
          data-testid="review-undo"
          onclick={() => void model.undo()}
        >
          Undo<kbd class="type-label text-muted-foreground">U</kbd>
        </Button>{/if}
      <span
        class="deck-name font-[family-name:var(--font-mixed)] type-meta"
        data-testid="review-deck-name"
      >
        {deckName}
      </span>
    </div>
  </header>

  {#if !model.current || model.loading || model.error || model.done || model.cards.length === 0}
    <div class="progress-header placeholder" aria-hidden="true">
      <p class="progress-copy type-label">&nbsp;</p>
      <div class="progress-track"></div>
    </div>
  {/if}

  {#if model.loading}
    <div class="state-stage">
      <p class="status type-body text-muted-foreground" role="status" data-testid="review-loading">
        Loading review cards…
      </p>
    </div>
  {:else if model.error}
    <div class="state-stage">
      <div class="state-card" role="alert">
        <h2 class="type-content-heading">Couldn’t load cards</h2>
        <p class="type-body text-muted-foreground">{model.error}</p>
        <Button
          variant="outline"
          size="sm"
          data-testid="review-retry"
          onclick={() => void model.loadSession(deckKey)}
        >
          Retry
        </Button>
      </div>
    </div>
  {:else if model.cards.length === 0}
    <div class="state-stage">
      <div class="state-card" data-testid="review-empty">
        <span class="state-icon"><BookOpen size={24} aria-hidden="true" /></span>
        {#if deckKey === null && model.summary && model.summary.newWords > 0 && model.summary.newAvailable === 0}
          <h2 class="type-content-heading">Daily new-card limit reached</h2>
          <p class="type-body text-muted-foreground">
            You’ve introduced today’s new cards. Due reviews still appear here, or come back tomorrow
            for more new words.
          </p>
        {:else}
          <h2 class="type-content-heading">Nothing due</h2>
          <p class="type-body text-muted-foreground">
            No saved words are due for review right now. New words join review gradually as you save
            them.
          </p>
        {/if}
        <Button variant="outline" data-testid="review-empty-vocabulary" onclick={onBrowse}>
          Browse vocabulary
        </Button>
      </div>
    </div>
  {:else if model.done}
    <div class="state-stage">
      <div class="state-card" data-testid="review-complete">
        <span class="state-icon"><Check size={24} aria-hidden="true" /></span>
        <h2 class="type-content-heading">Session complete</h2>
        <p class="type-body text-muted-foreground">{model.gradedCount} reviewed this session.</p>
        {#if deckKey === null && model.summary}<p class="muted type-body text-muted-foreground">
            {model.summary.due} due remaining
          </p>{/if}
        {#if model.gradeError}<p class="grade-error type-body text-destructive" role="alert">
            {model.gradeError}
          </p>{/if}
        <div class="state-actions">
          <Button data-testid="review-again-session" onclick={() => void model.loadSession(deckKey)}>
            Review again
          </Button>
          <Button variant="outline" onclick={onBrowse}>Browse vocabulary</Button>
        </div>
      </div>
    </div>
  {:else if model.current}
    {@const current = model.current}
    {@const type = partOfSpeech(current.entry)}
    <div class="progress-header">
      <p class="progress-copy type-label" data-testid="review-progress">
        <span>Card {Math.min(model.index + 1, model.cards.length)} of {model.cards.length}</span>
        {#if deckKey === null && model.summary}<span class="progress-meta type-meta">
            {model.sessionDue} due · {model.sessionNew} new
          </span>{/if}
      </p>
      <div
        class="progress-track"
        role="progressbar"
        aria-label="Session progress"
        aria-valuemin={0}
        aria-valuemax={model.cards.length}
        aria-valuenow={Math.min(model.index + 1, model.cards.length)}
      >
        <span class="progress-fill" style:width={`${progress}%`}></span>
      </div>
    </div>

    <div class="study-stage">
      <article class="flashcard" data-testid="review-card">
        <div class="card-top">
          {#if type}<span class="type-chip type-label">{type}</span>{/if}
        </div>
        {#if !model.revealed}
          <div class="prompt-stage">
            {#if current.mode === "cloze"}
              <p data-testid="review-prompt" class="prompt cloze type-content-heading" lang="ko">
                {normalizeDisplayText(current.prompt)}
              </p>
            {:else if current.mode === "meaning-word"}
              <p data-testid="review-prompt" class="prompt meaning-prompt type-content-heading">
                {normalizeDisplayText(current.prompt)}
              </p>
            {:else}
              <p data-testid="review-prompt" class="prompt word-prompt type-content-display" lang="ko">
                {normalizeDisplayText(current.prompt)}
              </p>
              {#if current.entry.definition?.hanja}<p
                  class="prompt-hanja type-body-lg text-muted-foreground"
                  lang="ko"
                  data-testid="review-prompt-hanja"
                >
                  {normalizeDisplayText(current.entry.definition.hanja)}
                </p>{/if}
            {/if}
          </div>
        {:else}
          <div class="answer" data-testid="review-answer">
            <p class="answer-word type-content-display" lang="ko">
              {normalizeDisplayText(current.word)}
            </p>
            {#if current.entry.definition?.hanja}<p
                class="answer-hanja type-body-lg text-muted-foreground"
                lang="ko"
                data-testid="review-answer-hanja"
              >
                {normalizeDisplayText(current.entry.definition.hanja)}
              </p>{/if}
            <div class="answer-divider" aria-hidden="true"></div>
            {#if current.meaning || current.entry.definition?.note}
              <section class="answer-section definition-section">
                <h3 class="type-eyebrow">Definition</h3>
                {#if current.meaning}<p class="answer-meaning type-body-lg">
                    {normalizeDisplayText(current.meaning)}
                  </p>{/if}
                {#if current.entry.definition?.note}<p
                    class="answer-note type-body text-muted-foreground"
                  >
                    {normalizeDisplayText(current.entry.definition.note)}
                  </p>{/if}
              </section>
            {/if}
            {#if current.entry.context}
              <section class="answer-section context-section">
                <h3 class="type-eyebrow">Example in context</h3>
                <p class="context type-body-lg" lang="ko">
                  {normalizeDisplayText(current.entry.context)}
                </p>
              </section>
            {/if}
            {#if current.entry.sourceTitle}<div class="card-meta">
                <span class="source type-meta">
                  Source: {normalizeDisplayText(current.entry.sourceTitle)}
                </span>
              </div>{/if}
          </div>
        {/if}
      </article>

      {#if !model.revealed}
        <div class="reveal-row">
          <Button size="lg" data-testid="review-reveal" onclick={() => model.reveal()}>
            <Eye size={16} aria-hidden="true" />Show answer
          </Button>
          <p class="hint type-meta">
            <kbd class="type-label text-muted-foreground">Space</kbd><span>to reveal</span>
          </p>
        </div>
      {:else}
        <div class="grade-row">
          <button
            type="button"
            class="grade-button again"
            data-testid="review-again"
            disabled={model.grading}
            onclick={() => void model.grade("again")}
          >
            {#if currentIntervals}<span class="grade-interval type-label">
                {formatInterval(currentIntervals.again)}
              </span>{/if}
            <span class="grade-label type-media-title">Again</span><kbd
              class="type-label text-muted-foreground"
            >
              1
            </kbd>
          </button>
          <button
            type="button"
            class="grade-button hard"
            data-testid="review-hard"
            disabled={model.grading}
            onclick={() => void model.grade("hard")}
          >
            {#if currentIntervals}<span class="grade-interval type-label">
                {formatInterval(currentIntervals.hard)}
              </span>{/if}
            <span class="grade-label type-media-title">Hard</span><kbd
              class="type-label text-muted-foreground"
            >
              2
            </kbd>
          </button>
          <button
            type="button"
            class="grade-button good"
            data-testid="review-good"
            disabled={model.grading}
            onclick={() => void model.grade("good")}
          >
            {#if currentIntervals}<span class="grade-interval type-label">
                {formatInterval(currentIntervals.good)}
              </span>{/if}
            <span class="grade-label type-media-title">Good</span><kbd
              class="type-label text-muted-foreground"
            >
              3
            </kbd>
          </button>
          <button
            type="button"
            class="grade-button easy"
            data-testid="review-easy"
            disabled={model.grading}
            onclick={() => void model.grade("easy")}
          >
            {#if currentIntervals}<span class="grade-interval type-label">
                {formatInterval(currentIntervals.easy)}
              </span>{/if}
            <span class="grade-label type-media-title">Easy</span><kbd
              class="type-label text-muted-foreground"
            >
              4
            </kbd>
          </button>
        </div>
        {#if model.gradeError}<p class="grade-error type-meta text-destructive" role="alert">
            {model.gradeError}
          </p>{/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .review-page {
    width: 100%;
    max-width: 720px;
    min-height: calc(var(--app-height) - 3.5rem - 3rem);
    margin-inline: auto;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }
  .session-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }
  .session-start {
    display: flex;
    flex-shrink: 0;
    margin-left: -12px;
  }
  .session-end {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    min-width: 0;
  }
  .deck-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
  }
  .progress-header {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .progress-header.placeholder {
    visibility: hidden;
  }
  .progress-copy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .progress-track {
    height: 4px;
    border-radius: 999px;
    background: var(--chip);
    overflow: hidden;
  }
  .progress-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--dashboard-progress);
    transition: width 180ms ease;
  }
  .study-stage {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .flashcard {
    position: relative;
    width: 100%;
    min-height: 320px;
    padding: 32px;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 20px;
    background: var(--card);
    box-shadow: 0 8px 24px color-mix(in oklch, var(--foreground) 5%, transparent);
  }
  .card-top {
    position: absolute;
    top: 32px;
    left: 32px;
    display: flex;
    align-items: center;
    min-height: 24px;
  }
  .type-chip {
    display: inline-flex;
    align-items: center;
    height: 24px;
    padding-inline: 8px;
    border-radius: 999px;
    background: var(--secondary);
  }
  .prompt-stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding-block: 24px;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .prompt {
    max-width: 100%;
  }
  .word-prompt {
    font-family: var(--font-korean);
  }
  .prompt-hanja {
    font-family: var(--font-mixed);
  }
  .cloze {
    font-family: var(--font-korean);
  }
  .answer {
    display: flex;
    flex-direction: column;
    gap: 16px;
    flex: 1;
    padding-top: 48px;
    overflow-wrap: anywhere;
  }
  .answer-word {
    font-family: var(--font-korean);
    text-align: center;
  }
  .answer-hanja {
    margin-top: -8px;
    font-family: var(--font-mixed);
    text-align: center;
    align-self: center;
  }
  .answer-divider {
    margin-block: 8px;
    border-top: 1px solid var(--border);
  }
  .answer-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .answer-note {
    white-space: pre-wrap;
  }
  .context-section {
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--secondary);
  }
  .context {
    font-family: var(--font-korean);
  }
  .card-meta {
    display: flex;
    align-items: center;
    margin-top: 4px;
  }
  .source {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .reveal-row {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .hint {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 24px;
    padding-inline: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--secondary);
    font-family: var(--font-ui);
  }
  .grade-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }
  .grade-button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 80px;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--card);
    color: var(--foreground);
    cursor: pointer;
    transition: background 150ms ease;
  }
  .grade-button:hover:not(:disabled) {
    background: var(--neutral-hover);
  }
  .grade-button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
  .grade-button.again .grade-interval {
    color: var(--review-grade-again);
  }
  .grade-button.hard .grade-interval {
    color: var(--review-grade-hard);
  }
  .grade-button.good .grade-interval {
    color: var(--review-grade-good);
  }
  .grade-button.easy .grade-interval {
    color: var(--review-grade-easy);
  }
  .grade-error {
    text-align: center;
  }
  .state-stage {
    display: flex;
    flex-direction: column;
  }
  .state-card {
    width: 100%;
    min-height: 320px;
    padding: 48px 32px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    text-align: center;
    border: 1px solid var(--border);
    border-radius: 20px;
    background: var(--card);
    box-shadow: 0 8px 24px color-mix(in oklch, var(--foreground) 5%, transparent);
  }
  .state-card p {
    max-width: 420px;
  }
  .state-card .muted {
    margin-top: -8px;
  }
  .state-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    margin-bottom: 4px;
    border: 1px solid var(--chip);
    border-radius: 999px;
    background: var(--hero);
    color: var(--foreground);
  }
  .state-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 4px;
  }
  @media (max-width: 640px) {
    .review-page {
      min-height: calc(var(--app-height) - 3.5rem - 3rem);
      gap: 16px;
    }
    .flashcard {
      min-height: 280px;
      padding: 24px;
    }
    .card-top {
      top: 24px;
      left: 24px;
    }
    .answer {
      padding-top: 40px;
    }
    .prompt-stage {
      padding-block: 16px;
    }
    .cloze,
    .meaning-prompt {
      font-size: 20px;
      line-height: 28px;
    }
    .state-card {
      min-height: 280px;
      padding: 32px 24px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .progress-fill,
    .grade-button {
      transition: none;
    }
  }
</style>
