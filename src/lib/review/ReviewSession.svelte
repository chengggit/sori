<script lang="ts">
  import { onMount } from "svelte";
  import { ArrowLeft } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { ReviewModel } from "./state.svelte";
  import { normalizeDisplayText } from "$lib/text";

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
      else if (event.code === "Digit2") void model.grade("good");
      else if (event.code === "Digit3") void model.grade("easy");
    }
    if (event.code === "KeyU" && model.canUndo) void model.undo();
  }
</script>

<svelte:window onkeydown={onKeydown} />
<div class="review-page" data-testid="review-page">
  <div class="session-bar">
    <Button variant="ghost" size="sm" data-testid="review-back" onclick={onBack}>
      <ArrowLeft size={16} aria-hidden="true" />Decks
    </Button>
    <span class="deck-name" data-testid="review-deck-name">{deckName}</span>
  </div>
  {#if model.loading}
    <p class="status" role="status" data-testid="review-loading">Loading review cards…</p>
  {:else if model.error}
    <div class="load-error" role="alert">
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
  {:else if model.cards.length === 0}
    <div class="empty" data-testid="review-empty">
      <h2>Nothing due</h2>
      <p>
        No saved words are due for review right now. New words join review gradually as you save them.
      </p>
      <Button variant="outline" data-testid="review-empty-vocabulary" onclick={onBrowse}>
        Browse vocabulary
      </Button>
    </div>
  {:else if model.done}
    <div class="complete" data-testid="review-complete">
      <h2>Session complete</h2>
      <p>{model.gradedCount} reviewed this session.</p>
      {#if deckKey === null && model.summary}<p class="muted">
          {model.summary.due} due remaining
        </p>{/if}
      {#if model.gradeError}<p class="grade-error" role="alert">{model.gradeError}</p>{/if}
      <div class="actions">
        <Button data-testid="review-again-session" onclick={() => void model.loadSession(deckKey)}>
          Review again
        </Button>
        <Button variant="outline" onclick={onBrowse}>Browse vocabulary</Button>
      </div>
      {#if model.canUndo}<div class="undo-row">
          <Button variant="ghost" size="sm" data-testid="review-undo" onclick={() => void model.undo()}>
            Undo last grade (U)
          </Button>
        </div>{/if}
    </div>
  {:else if model.current}
    {@const current = model.current}
    <p class="progress" data-testid="review-progress">
      Card {Math.min(model.index + 1, model.cards.length)} of {model.cards
        .length}{#if deckKey === null && model.summary}
        · {model.summary.dueReviews} due · {Math.min(model.summary.newWords, 10)} new{/if}
    </p>
    <div class="card" data-testid="review-card">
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
      {#if current.promptDetail}<p class="prompt-detail" data-testid="review-prompt-detail">
          {current.promptDetail}
        </p>{/if}
      {#if !model.revealed}
        <div class="reveal-row">
          <Button data-testid="review-reveal" onclick={() => model.reveal()}>Show answer</Button>
          <p class="hint">Space to reveal · 1/2/3 to grade</p>
        </div>
      {:else}
        <div class="answer" data-testid="review-answer">
          {#if current.mode !== "word-meaning"}<p class="answer-word" lang="ko">
              {normalizeDisplayText(current.word)}
            </p>{/if}
          {#if current.meaning}<section>
              <h3>Meaning</h3>
              <p>{normalizeDisplayText(current.meaning)}</p>
            </section>{/if}
          {#if current.entry.context}<section>
              <h3>Context</h3>
              <p class="context" lang="ko">{normalizeDisplayText(current.entry.context)}</p>
            </section>{/if}
          {#if current.entry.sourceTitle}<section>
              <h3>Source</h3>
              <p class="source">{normalizeDisplayText(current.entry.sourceTitle)}</p>
            </section>{/if}
          {#if current.entry.definition?.note}<section>
              <h3>Note</h3>
              <p class="note">{normalizeDisplayText(current.entry.definition.note)}</p>
            </section>{/if}
        </div>
        <div class="grade-row">
          <Button
            variant="outline"
            data-testid="review-again"
            disabled={model.grading}
            onclick={() => void model.grade("again")}
          >
            Again · 1
          </Button>
          <Button
            data-testid="review-good"
            disabled={model.grading}
            onclick={() => void model.grade("good")}
          >
            Good · 2
          </Button>
          <Button
            variant="outline"
            data-testid="review-easy"
            disabled={model.grading}
            onclick={() => void model.grade("easy")}
          >
            Easy · 3
          </Button>
        </div>
      {/if}
      {#if model.gradeError}<p class="grade-error" role="alert">{model.gradeError}</p>{/if}
    </div>
    {#if model.canUndo}<div class="undo-row">
        <Button variant="ghost" size="sm" data-testid="review-undo" onclick={() => void model.undo()}>
          Undo last grade (U)
        </Button>
      </div>{/if}
  {/if}
</div>

<style>
  .review-page {
    width: 100%;
    max-width: 640px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .session-bar {
    display: flex;
    align-items: center;
    gap: 12px;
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
  }
  .status {
    font-size: 14px;
    color: var(--muted-foreground);
  }
  .load-error {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 14px;
    color: var(--destructive);
  }
  .empty,
  .complete {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 12px;
    min-height: 288px;
    padding: 24px;
    color: var(--muted-foreground);
  }
  .empty h2,
  .complete h2 {
    font-weight: 600;
    color: var(--foreground);
  }
  .empty p,
  .complete p {
    font-size: 14px;
  }
  .muted {
    color: var(--muted-foreground);
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .progress {
    font-size: 12px;
    color: var(--muted-foreground);
  }
  .card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 28px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    overflow-wrap: anywhere;
  }
  .prompt {
    text-align: center;
  }
  .word-prompt {
    font-family: var(--font-korean);
    font-size: 32px;
    font-weight: 600;
    line-height: 40px;
  }
  .cloze {
    font-family: var(--font-korean);
    font-size: 20px;
    line-height: 1.6;
  }
  .meaning-prompt {
    font-size: 20px;
    line-height: 1.5;
  }
  .prompt-detail {
    font-size: 12px;
    color: var(--muted-foreground);
    text-align: center;
    margin-top: -10px;
  }
  .reveal-row {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .hint {
    font-size: 12px;
    color: var(--muted-foreground);
  }
  .answer {
    display: flex;
    flex-direction: column;
  }
  .answer-word {
    font-family: var(--font-korean);
    font-size: 32px;
    font-weight: 600;
    line-height: 40px;
    text-align: center;
    margin-bottom: 16px;
  }
  .answer section {
    border-top: 1px solid var(--border);
    padding-top: 16px;
    margin-top: 16px;
  }
  .answer-word + section {
    margin-top: 0;
  }
  .answer h3 {
    font-size: 12px;
    font-weight: 600;
    color: var(--muted-foreground);
    margin-bottom: 8px;
  }
  .answer section p {
    font-size: 14px;
    line-height: 1.55;
  }
  .context {
    font-family: var(--font-korean);
    font-size: 14px;
    line-height: 1.65;
  }
  .source,
  .note {
    color: var(--muted-foreground);
  }
  .note {
    white-space: pre-wrap;
  }
  .grade-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .grade-error {
    font-size: 12px;
    color: var(--destructive);
    text-align: center;
  }
  .undo-row {
    display: flex;
    justify-content: center;
  }
  @media (max-width: 560px) {
    .card {
      padding: 20px;
    }
    .word-prompt,
    .answer-word {
      font-size: 28px;
      line-height: 36px;
    }
    .cloze,
    .meaning-prompt {
      font-size: 18px;
    }
  }
</style>
