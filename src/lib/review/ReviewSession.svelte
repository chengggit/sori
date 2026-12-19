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
          Undo<kbd>U</kbd>
        </Button>{/if}
      <span class="deck-name" data-testid="review-deck-name">{deckName}</span>
    </div>
  </header>

  {#if !model.current || model.loading || model.error || model.done || model.cards.length === 0}
    <div class="progress-header placeholder" aria-hidden="true">
      <p class="progress-copy">&nbsp;</p>
      <div class="progress-track"></div>
    </div>
  {/if}

  {#if model.loading}
    <div class="state-stage">
      <p class="status" role="status" data-testid="review-loading">Loading review cards…</p>
    </div>
  {:else if model.error}
    <div class="state-stage">
      <div class="state-card" role="alert">
        <h2>Couldn’t load cards</h2>
        <p>{model.error}</p>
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
          <h2>Daily new-card limit reached</h2>
          <p>
            You’ve introduced today’s new cards. Due reviews still appear here, or come back tomorrow
            for more new words.
          </p>
        {:else}
          <h2>Nothing due</h2>
          <p>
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
        <h2>Session complete</h2>
        <p>{model.gradedCount} reviewed this session.</p>
        {#if deckKey === null && model.summary}<p class="muted">
            {model.summary.due} due remaining
          </p>{/if}
        {#if model.gradeError}<p class="grade-error" role="alert">{model.gradeError}</p>{/if}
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
      <p class="progress-copy" data-testid="review-progress">
        <span>Card {Math.min(model.index + 1, model.cards.length)} of {model.cards.length}</span>
        {#if deckKey === null && model.summary}<span class="progress-meta">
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
          {#if type}<span class="type-chip">{type}</span>{/if}
        </div>
        {#if !model.revealed}
          <div class="prompt-stage">
            {#if current.mode === "cloze"}
              <p data-testid="review-prompt" class="prompt cloze" lang="ko">
                {normalizeDisplayText(current.prompt)}
              </p>
            {:else if current.mode === "meaning-word"}
              <p data-testid="review-prompt" class="prompt meaning-prompt">
                {normalizeDisplayText(current.prompt)}
              </p>
            {:else}
              <p data-testid="review-prompt" class="prompt word-prompt" lang="ko">
                {normalizeDisplayText(current.prompt)}
              </p>
            {/if}
          </div>
        {:else}
          <div class="answer" data-testid="review-answer">
            <p class="answer-word" lang="ko">{normalizeDisplayText(current.word)}</p>
            <div class="answer-divider" aria-hidden="true"></div>
            {#if current.meaning || current.entry.definition?.note}
              <section class="answer-section definition-section">
                <h3>Definition</h3>
                {#if current.meaning}<p class="answer-meaning">
                    {normalizeDisplayText(current.meaning)}
                  </p>{/if}
                {#if current.entry.definition?.note}<p class="answer-note">
                    {normalizeDisplayText(current.entry.definition.note)}
                  </p>{/if}
              </section>
            {/if}
            {#if current.entry.context}
              <section class="answer-section context-section">
                <h3>Example in context</h3>
                <p class="context" lang="ko">{normalizeDisplayText(current.entry.context)}</p>
              </section>
            {/if}
            {#if current.entry.sourceTitle}<div class="card-meta">
                <span class="source">Source: {normalizeDisplayText(current.entry.sourceTitle)}</span>
              </div>{/if}
          </div>
        {/if}
      </article>

      {#if !model.revealed}
        <div class="reveal-row">
          <Button size="lg" data-testid="review-reveal" onclick={() => model.reveal()}>
            <Eye size={16} aria-hidden="true" />Show answer
          </Button>
          <p class="hint"><kbd>Space</kbd><span>to reveal</span></p>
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
            {#if currentIntervals}<span class="grade-interval">
                {formatInterval(currentIntervals.again)}
              </span>{/if}
            <span class="grade-label">Again</span><kbd>1</kbd>
          </button>
          <button
            type="button"
            class="grade-button hard"
            data-testid="review-hard"
            disabled={model.grading}
            onclick={() => void model.grade("hard")}
          >
            {#if currentIntervals}<span class="grade-interval">
                {formatInterval(currentIntervals.hard)}
              </span>{/if}
            <span class="grade-label">Hard</span><kbd>2</kbd>
          </button>
          <button
            type="button"
            class="grade-button good"
            data-testid="review-good"
            disabled={model.grading}
            onclick={() => void model.grade("good")}
          >
            {#if currentIntervals}<span class="grade-interval">
                {formatInterval(currentIntervals.good)}
              </span>{/if}
            <span class="grade-label">Good</span><kbd>3</kbd>
          </button>
          <button
            type="button"
            class="grade-button easy"
            data-testid="review-easy"
            disabled={model.grading}
            onclick={() => void model.grade("easy")}
          >
            {#if currentIntervals}<span class="grade-interval">
                {formatInterval(currentIntervals.easy)}
              </span>{/if}
            <span class="grade-label">Easy</span><kbd>4</kbd>
          </button>
        </div>
        {#if model.gradeError}<p class="grade-error" role="alert">{model.gradeError}</p>{/if}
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
    font-size: 12px;
    line-height: 16px;
    color: var(--muted-foreground);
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
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
    color: var(--foreground);
  }
  .progress-meta {
    color: var(--muted-foreground);
    font-weight: 400;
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
    color: var(--foreground);
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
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
    font-size: 40px;
    font-weight: 600;
    line-height: 48px;
  }
  .meaning-prompt {
    font-size: 24px;
    font-weight: 600;
    line-height: 32px;
  }
  .cloze {
    font-family: var(--font-korean);
    font-size: 24px;
    font-weight: 500;
    line-height: 32px;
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
    font-size: 40px;
    font-weight: 600;
    line-height: 48px;
    text-align: center;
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
  .answer-section h3 {
    font-size: 12px;
    line-height: 16px;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }
  .answer-meaning {
    font-size: 16px;
    line-height: 24px;
    font-weight: 400;
  }
  .answer-note {
    font-size: 14px;
    line-height: 20px;
    color: var(--muted-foreground);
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
    font-size: 16px;
    font-weight: 500;
    line-height: 24px;
  }
  .card-meta {
    display: flex;
    align-items: center;
    margin-top: 4px;
    font-size: 12px;
    line-height: 16px;
    color: var(--muted-foreground);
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
    font-size: 12px;
    line-height: 16px;
    color: var(--muted-foreground);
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
    color: var(--muted-foreground);
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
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
  .grade-interval {
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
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
  .grade-label {
    font-size: 14px;
    line-height: 20px;
    font-weight: 600;
  }
  .grade-error {
    font-size: 12px;
    line-height: 16px;
    color: var(--destructive);
    text-align: center;
  }
  .state-stage {
    display: flex;
    flex-direction: column;
  }
  .status {
    font-size: 14px;
    line-height: 20px;
    color: var(--muted-foreground);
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
  .state-card h2 {
    font-size: 24px;
    line-height: 32px;
    font-weight: 600;
  }
  .state-card p {
    max-width: 420px;
    font-size: 14px;
    line-height: 20px;
    color: var(--muted-foreground);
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
    .word-prompt,
    .answer-word {
      font-size: 32px;
      line-height: 40px;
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
