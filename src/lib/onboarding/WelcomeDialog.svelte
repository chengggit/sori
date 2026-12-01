<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { FileText, Film, ArrowRight, ExternalLink } from "@lucide/svelte";
  import * as Sheet from "$lib/components/ui/sheet";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import SubscriptionsContent from "$lib/youtube/SubscriptionsContent.svelte";
  import type { Discovery } from "$lib/home/discovery.svelte";
  import { platform } from "../../platform";
  import { finishWelcome, WelcomeModel } from "./state.svelte";

  let { discovery }: { discovery: Discovery } = $props();
  const model = new WelcomeModel(untrack(() => discovery));
  let externalError = $state("");
  onDestroy(() => model.dispose());
  function finish() {
    finishWelcome();
    if (model.step === 3) void discovery.refresh();
  }
  async function openGuide(url: string) {
    const reply = await platform.invoke("shell:openExternal", { url });
    externalError = reply.ok ? "" : reply.error;
  }
</script>

<Sheet.Root
  open
  onOpenChange={(open) => {
    if (!open) finish();
  }}
>
  <Sheet.Content
    class="max-w-[600px] rounded-2xl border-0 gap-0 pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    showCloseButton={!model.busy}
    onEscapeKeydown={(event) => {
      if (model.busy) event.preventDefault();
    }}
    onInteractOutside={(event) => {
      if (model.busy) event.preventDefault();
    }}
    data-testid="welcome-dialog"
  >
    <Sheet.Header class="p-6 pb-4">
      <p class="mb-2 text-xs text-muted-foreground">
        Step {model.step} of 3 · {model.step === 1
          ? "Your content"
          : model.step === 2
            ? "YouTube · Optional"
            : "Subscriptions · Optional"}
      </p>
      <Sheet.Title class="text-2xl">
        {model.step === 1
          ? "Welcome to Sori"
          : model.step === 2
            ? "Connect YouTube"
            : "Build your video feed"}
      </Sheet.Title>
      <Sheet.Description>
        {model.step === 1
          ? "Learn Korean with your own documents and videos. Reading, playback and saved vocabulary work offline."
          : model.step === 2
            ? "An API key enables video search and channel discovery. You can open YouTube links without one."
            : "Add a channel link or @handle to see its videos on Home. You can add more channels later."}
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
          disabled={model.busy}
          onclick={() => model.importContent("document")}
        >
          Choose a text or PDF file
        </Button>
        <label class="grid gap-2">
          Title<Input bind:value={model.title} disabled={model.busy} />
        </label>
        <label class="grid gap-2">
          Text<textarea
            class="min-h-36 rounded-xl border border-input bg-transparent p-3"
            placeholder="Paste or type Korean text"
            bind:value={model.text}
            disabled={model.busy}></textarea>
        </label>
        {#if model.importError}<p role="alert" class="text-sm text-destructive">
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
          class="h-auto min-h-28 flex-col items-start whitespace-normal p-4 text-left"
          disabled={model.busy}
          onclick={() => {
            model.importError = "";
            model.documentOpen = true;
          }}
        >
          <FileText size={24} /><span>Import a document</span><span
            class="text-xs font-normal text-muted-foreground"
          >
            Read a TXT or PDF, or paste text.
          </span>
        </Button>
        <Button
          variant="outline"
          class="h-auto min-h-28 flex-col items-start whitespace-normal p-4 text-left"
          disabled={model.busy}
          onclick={() => model.importContent("video")}
        >
          <Film size={24} /><span>Import a video</span><span
            class="text-xs font-normal text-muted-foreground"
          >
            Watch a video from your computer.
          </span>
        </Button>
      </div>
      {#if model.importError}<p role="alert" class="px-6 pb-4 text-sm text-destructive">
          {model.importError}
        </p>{/if}
      {#if model.importMessage}<p role="status" class="px-6 pb-4 text-sm text-muted-foreground">
          {model.importMessage}
        </p>{/if}
    {:else if model.step === 2}
      <div class="space-y-4 px-6 pb-4">
        <ol class="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Create or select a project in Google Cloud Console.</li>
          <li>
            In the API Library, enable <strong class="font-medium text-foreground">
              YouTube Data API v3
            </strong>.
          </li>
          <li>
            Open Credentials → Create credentials → API key. Restrict it to YouTube Data API v3, then
            copy it here.
          </li>
        </ol>
        <div class="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onclick={() =>
              openGuide("https://console.cloud.google.com/apis/library/youtube.googleapis.com")}
          >
            <ExternalLink size={14} />Google Cloud Console
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onclick={() => openGuide("https://developers.google.com/youtube/data/getting-started")}
          >
            Setup guide
          </Button>
        </div>
        {#if externalError}<p role="alert" class="text-sm text-destructive">{externalError}</p>{/if}
        <label class="grid gap-2 text-sm font-medium">
          YouTube API key
          <Input
            type="password"
            autocomplete="off"
            spellcheck={false}
            bind:value={model.settings.youtubeKey}
            disabled={!model.settings.youtube.ready || model.busy}
            placeholder={model.settings.hasYoutubeKey
              ? "An API key is already configured"
              : "Paste your YouTube Data API key"}
          />
        </label>
        {#if model.settings.youtube.loading}<p role="status" class="text-sm text-muted-foreground">
            Loading YouTube settings…
          </p>{/if}
        {#if model.settings.youtube.error}<p role="alert" class="text-sm text-destructive">
            {model.settings.youtube.error}
          </p>{/if}
        {#if !model.settings.youtube.ready && !model.settings.youtube.loading}<Button
            variant="outline"
            size="sm"
            onclick={() => model.settings.loadYoutube()}
          >
            Retry settings
          </Button>{/if}
        {#if discovery.configurationError}<p role="alert" class="text-sm text-destructive">
            {discovery.configurationError}
          </p>{/if}
      </div>
    {:else}
      <SubscriptionsContent model={model.subscriptions} />
    {/if}
    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border p-5">
      <Button variant="ghost" disabled={model.busy} onclick={finish}>Skip setup</Button>
      <div class="flex gap-2">
        {#if model.step > 1 || model.documentOpen}<Button
            variant="outline"
            disabled={model.busy}
            onclick={() => {
              if (model.documentOpen) model.documentOpen = false;
              else model.step--;
            }}
          >
            Back
          </Button>{/if}
        {#if model.step === 1 && !model.documentOpen}<Button
            disabled={model.busy}
            onclick={() => (model.step = 2)}
          >
            Next<ArrowRight size={15} />
          </Button>
        {:else if model.step === 2}<Button
            disabled={moving ||
              model.busy ||
              !model.settings.youtube.ready ||
              (!model.settings.youtubeKey.trim() && !model.settings.hasYoutubeKey)}
            onclick={() => model.connect()}
          >
            {model.busy
              ? "Saving…"
              : model.settings.hasYoutubeKey && !model.settings.youtubeKey.trim()
                ? "Continue"
                : "Save and continue"}<ArrowRight size={15} />
          </Button>
        {:else if model.step === 3}<Button
            disabled={model.busy}
            onclick={() => {
              finish();
            }}
          >
            Finish
          </Button>{/if}
      </div>
    </div>
  </Sheet.Content>
</Sheet.Root>
