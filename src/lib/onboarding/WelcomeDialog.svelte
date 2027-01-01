<script lang="ts">
  import { onDestroy, untrack, tick } from "svelte";
  import { FileText, Film, ArrowRight } from "@lucide/svelte";
  import * as Sheet from "$lib/components/ui/sheet";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Switch } from "$lib/components/ui/switch";
  import SubscriptionsContent from "$lib/youtube/SubscriptionsContent.svelte";
  import type { Discovery } from "$lib/home/discovery.svelte";
  import { ui } from "$lib/ui-state.svelte";
  import { finishWelcome, welcome, WelcomeModel } from "./state.svelte";

  let { discovery, onClosed }: { discovery: Discovery; onClosed: () => void } = $props();
  const model = new WelcomeModel(untrack(() => discovery));
  let viewport: HTMLDivElement | null = $state(null);
  let content: HTMLDivElement | null = $state(null);
  let moving = $state(false);
  let alive = true;
  // Tracks Web Animations for cancel-on-destroy; it never drives rendering.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const animations = new Set<Animation>();
  onDestroy(() => {
    alive = false;
    model.dispose();
    for (const animation of animations) animation.cancel();
  });
  async function changeStep(next: number) {
    if (moving || model.busy || next === model.step || !viewport || !content) return;
    moving = true;
    const frame = viewport,
      body = content;
    const direction = next > model.step ? 1 : -1;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const before = body.offsetHeight;
    const play = (element: HTMLElement, frames: Keyframe[], duration: number) => {
      const animation = element.animate(frames, {
        duration,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      });
      animations.add(animation);
      return animation;
    };
    try {
      if (!reduced) {
        frame.style.height = `${before}px`;
        await play(
          body,
          [
            { opacity: 1, transform: "translateX(0)" },
            { opacity: 0, transform: `translateX(${-direction * 20}px)` },
          ],
          60,
        ).finished;
      }
      if (!alive) return;
      model.step = next;
      await tick();
      if (!alive) return;
      for (const animation of animations) animation.cancel();
      animations.clear();
      if (!reduced) {
        const after = body.offsetHeight;
        frame.style.height = `${after}px`;
        const height = play(frame, [{ height: `${before}px` }, { height: `${after}px` }], 160);
        const slide = play(
          body,
          [
            { opacity: 0, transform: `translateX(${direction * 20}px)` },
            { opacity: 1, transform: "translateX(0)" },
          ],
          160,
        );
        await Promise.all([height.finished, slide.finished]);
      }
    } catch {
      // Closing the dialog cancels pending motion.
    } finally {
      for (const animation of animations) animation.cancel();
      animations.clear();
      frame.style.height = "";
      moving = false;
      if (alive) {
        await tick();
        const heading = body.querySelector<HTMLElement>('[data-slot="sheet-title"]');
        heading?.setAttribute("tabindex", "-1");
        heading?.focus({ preventScroll: true });
      }
    }
  }
  function finish() {
    finishWelcome();
    if (model.step >= 2) void discovery.refresh();
  }
</script>

<Sheet.Root
  open={welcome.open}
  onOpenChangeComplete={(open) => {
    if (!open) onClosed();
  }}
  onOpenChange={(open) => {
    if (!open) finish();
  }}
>
  <Sheet.Content
    class="max-w-[600px] gap-0 rounded-2xl border-0 pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    showCloseButton={false}
    onEscapeKeydown={(event: Event) => {
      event.preventDefault();
    }}
    onInteractOutside={(event: Event) => {
      event.preventDefault();
    }}
    data-testid="welcome-dialog"
  >
    <div class="welcome-viewport" bind:this={viewport}>
      <div bind:this={content} inert={moving} data-testid="welcome-step">
        <Sheet.Header class="p-6 pb-4">
          <div
            class="welcome-progress"
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuemin={1}
            aria-valuemax={3}
            aria-valuenow={model.step}
            aria-valuetext={`Step ${model.step} of 3`}
            data-testid="welcome-progress"
          >
            {#each [1, 2, 3] as step (step)}<span
                class="welcome-progress-segment"
                class:active={step === model.step}
                aria-hidden="true"
              ></span>{/each}
          </div>
          <Sheet.Title size="lg">
            {model.step === 1
              ? "Welcome to Sori"
              : model.step === 2
                ? "Build your video feed"
                : "Stay up to date"}
          </Sheet.Title>
          <Sheet.Description>
            {model.step === 1
              ? "Learn Korean with your own documents and videos. Reading, playback and saved vocabulary work offline."
              : model.step === 2
                ? "Add a channel link or @handle to see its videos on Home. You can add more channels later."
                : "Choose how you'd like to keep the app current."}
          </Sheet.Description>
        </Sheet.Header>
        {#if model.step === 1 && model.documentOpen}
          <form
            class="grid gap-3 px-6 pb-4"
            onsubmit={(event) => {
              event.preventDefault();
              void model.importContent("text");
            }}
          >
            <Button
              variant="outline"
              type="button"
              disabled={model.busy || moving}
              onclick={() => model.importContent("document")}
            >
              Choose a text or PDF file
            </Button>
            <label class="grid gap-2 type-body">
              Title<Input bind:value={model.title} disabled={model.busy || moving} />
            </label>
            <label class="grid gap-2 type-body">
              Text<textarea
                class="min-h-36 rounded-xl border border-border bg-input p-3 type-body"
                placeholder="Paste or type Korean text"
                bind:value={model.text}
                disabled={model.busy || moving}></textarea>
            </label>
            {#if model.importError}<p role="alert" class="type-body text-destructive">
                {model.importError}
              </p>{/if}
            <Button type="submit" disabled={model.busy || !model.text.trim()}>
              {model.importing ? "Importing…" : "Import text"}
            </Button>
          </form>
        {:else if model.step === 1}
          <div class="grid gap-3 px-6 pb-4 sm:grid-cols-2">
            <Button
              variant="outline"
              class="h-auto min-h-28 flex-col items-start p-4 text-left whitespace-normal"
              disabled={model.busy || moving}
              onclick={() => {
                model.importError = "";
                model.documentOpen = true;
              }}
            >
              <FileText size={24} /><span>Import a document</span><span class="type-meta">
                Read a TXT or PDF, or paste text.
              </span>
            </Button>
            <Button
              variant="outline"
              class="h-auto min-h-28 flex-col items-start p-4 text-left whitespace-normal"
              disabled={model.busy || moving}
              onclick={() => model.importContent("video")}
            >
              <Film size={24} /><span>Import a video</span><span class="type-meta">
                Watch a video from your computer.
              </span>
            </Button>
          </div>
          {#if model.importError}<p role="alert" class="px-6 pb-4 type-body text-destructive">
              {model.importError}
            </p>{/if}
          {#if model.importMessage}<p role="status" class="px-6 pb-4 type-body text-muted-foreground">
              {model.importMessage}
            </p>{/if}
        {:else if model.step === 2}
          <SubscriptionsContent model={model.subscriptions} />
        {:else}
          <div class="welcome-updates" data-testid="welcome-updates">
            <div class="welcome-updates-copy">
              <span class="type-content-card-title">Check for updates automatically</span>
              <p class="hint type-hint">
                Checks GitHub Releases once a day. You can change this in Settings.
              </p>
            </div>
            <div class="welcome-updates-toggle">
              <Switch
                label="Check for updates automatically"
                showLabel={false}
                bind:checked={ui.checkUpdatesAutomatically}
              />
            </div>
          </div>
        {/if}
      </div>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border p-6">
      <Button variant="ghost" disabled={model.busy || moving} onclick={finish}>Skip setup</Button>
      <div class="flex gap-2">
        {#if model.step > 1 || model.documentOpen}<Button
            variant="outline"
            disabled={model.busy || moving}
            onclick={() => {
              if (model.documentOpen) model.documentOpen = false;
              else void changeStep(model.step - 1);
            }}
          >
            Back
          </Button>{/if}
        {#if model.step === 3 || (model.step === 1 && model.documentOpen)}<Button
            disabled={model.busy || moving}
            onclick={() => {
              finish();
            }}
          >
            Finish
          </Button>
        {:else}<Button disabled={model.busy || moving} onclick={() => changeStep(model.step + 1)}>
            Next<ArrowRight size={16} />
          </Button>{/if}
      </div>
    </div>
  </Sheet.Content>
</Sheet.Root>

<style>
  .welcome-viewport {
    overflow: hidden;
    flex-shrink: 0;
  }
  .welcome-viewport :global([data-slot="sheet-title"]:focus) {
    outline: none;
  }
  .welcome-progress {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
  }
  .welcome-progress-segment {
    width: 48px;
    height: 4px;
    border-radius: 999px;
    background: var(--chip);
  }
  .welcome-progress-segment.active {
    background: var(--dashboard-progress);
  }
  .welcome-updates {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 16px;
    margin: 0 24px 24px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--neutral-hover);
  }
  .welcome-updates-copy {
    display: grid;
    gap: 4px;
  }
</style>
