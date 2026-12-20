<script lang="ts">
  import { animateContentShift } from "$lib/analysis/content-motion.svelte";
  import MediaTitle from "$lib/components/media/MediaTitle.svelte";
  import { ArrowLeft } from "@lucide/svelte";
  import { onMount, onDestroy, untrack } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import AnalysisSidebar from "$lib/analysis/AnalysisSidebar.svelte";
  import CaptionOverlay from "$lib/video/CaptionOverlay.svelte";
  import LocalPlayerControls from "$lib/video/LocalPlayerControls.svelte";
  import TranscriptPanel from "$lib/video/TranscriptPanel.svelte";
  import YouTubeCaptionControls from "$lib/video/YouTubeCaptionControls.svelte";
  import YouTubePlayer from "$lib/video/YouTubePlayer.svelte";
  import { platform } from "../platform";
  import { WatchSession } from "$lib/video/session.svelte";
  import { activeSubtitleCues, type SubtitleCue } from "$lib/video/subtitles";
  import type { Analysis } from "$lib/reader/analysis";
  import type { TokenBlock } from "$lib/reader/tokens";
  import type { PlaybackControls } from "$lib/video/playback";
  import { sentenceContext } from "$lib/text";
  import { youtubeEmbedSettings } from "$lib/youtube/commands";

  let {
    videoId = 0,
    youtubeId = "",
    onBack,
  }: { videoId?: number; youtubeId?: string; onBack: () => void } = $props();
  const session = new WatchSession(
    untrack(() => videoId),
    untrack(() => youtubeId),
  );
  let video = $state<HTMLVideoElement>();
  let stage = $state<HTMLDivElement>();
  let playing = $state(false),
    seconds = $state(0),
    duration = $state(0),
    fullscreen = $state(false);
  let ready = $state(false),
    volume = $state(1),
    muted = $state(false);
  let awake = $state(true),
    menuOpen = $state(false),
    captionsVisible = $state(true);
  let selected = $state<Analysis | null>(null),
    compact = $state(false);
  let selectedCaption = $state.raw<{ cue: SubtitleCue; start: number } | null>(null);
  let resumeAfterLookup = false,
    lastSaved = 0,
    alive = true;
  let controls: PlaybackControls | undefined;
  let hideTimer: ReturnType<typeof setTimeout>;
  const showControls = $derived(awake || !playing || menuOpen || !!selected);
  // YouTube's settings sheet is inside a cross-origin iframe. Electron main can
  // inspect that frame for the sheet's class; poll only while it can be open.
  let youtubeSettingsOpen = $state(false);
  $effect(() => {
    // YouTube's controls and our own can auto-hide independently. Poll only
    // while controls can be open, and keep polling while the sheet is open so
    // closing it is still detected.
    if (!youtubeId) {
      youtubeSettingsOpen = false;
      return;
    }
    if (!awake && !menuOpen && !selected && !youtubeSettingsOpen) return;
    let active = true;
    const check = async () => {
      const reply = await youtubeEmbedSettings();
      if (active) youtubeSettingsOpen = reply.ok && !!reply.data;
    };
    void check();
    const timer = setInterval(() => void check(), 500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  });
  const activePrimary = $derived(
    captionsVisible && session.primary !== "off"
      ? activeSubtitleCues(session.primaryCues, seconds)
      : [],
  );
  const activeSecondary = $derived(
    captionsVisible && session.secondary !== "off"
      ? activeSubtitleCues(session.secondaryCues, seconds)
      : [],
  );
  const lookupSource = $derived(session.wordSource);
  function wake() {
    awake = true;
    clearTimeout(hideTimer);
    // YouTube keeps its controls visible a bit longer than our local player.
    hideTimer = setTimeout(() => (awake = false), youtubeId ? 4000 : 2500);
  }
  function play() {
    if (youtubeId) controls?.play();
    else if (video)
      void video.play().catch((error) => {
        if (alive) session.error = `Could not play this video. ${String(error)}`;
      });
  }
  function pause() {
    if (youtubeId) controls?.pause();
    else video?.pause();
  }
  function togglePlay() {
    if (playing) pause();
    else play();
    if (!youtubeId) wake();
  }
  function checkpoint() {
    if (video && ready) seconds = video.currentTime;
    if (ready) {
      lastSaved = seconds;
      void session.save(seconds, duration);
    }
  }
  function onTime(value = video?.currentTime ?? 0, length = video?.duration ?? duration) {
    seconds = value;
    if (Number.isFinite(length)) duration = length;
    if (Math.abs(seconds - lastSaved) >= 5) checkpoint();
  }
  function seekTo(value: number) {
    const next = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, value));
    closeLookup(false);
    seconds = next;
    if (youtubeId) controls?.seek(next);
    else if (video && ready) video.currentTime = next;
    checkpoint();
    if (!youtubeId) wake();
  }
  async function toggleFullscreen() {
    closeLookup(false);
    menuOpen = false;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage?.requestFullscreen();
    } catch (error) {
      session.error = `Could not enter fullscreen. ${String(error)}`;
    }
    if (!youtubeId) wake();
  }
  function closeLookup(resume = true) {
    selected = null;
    selectedCaption = null;
    compact = false;
    if (resume && resumeAfterLookup) play();
    resumeAfterLookup = false;
  }
  function analyze(block: TokenBlock, context: string, caption = false) {
    if (!selected) resumeAfterLookup = playing;
    pause();
    selectedCaption = null;
    selected = { word: block.text, context, tokens: block.morphemes };
    compact = caption;
  }
  function analyzeCaption(cue: SubtitleCue, block: TokenBlock) {
    analyze(block, sentenceContext(cue.text, block.start, block.end), true);
    selectedCaption = { cue, start: block.start };
  }
  function onKey(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      (event.target instanceof HTMLElement && event.target.closest("[data-testid=analysis-panel]"))
    )
      return;
    if (event.key === "Escape") {
      if (menuOpen) {
        menuOpen = false;
        event.preventDefault();
        return;
      }
      if (selected) {
        closeLookup();
        event.preventDefault();
        return;
      }
      if (fullscreen) {
        event.preventDefault();
        void toggleFullscreen();
      }
      return;
    }
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.isComposing ||
      (event.target instanceof HTMLElement &&
        event.target.closest(
          "input,textarea,select,button,[role=button],[data-testid=analysis-panel],[data-testid=caption-definition]",
        ))
    )
      return;
    if (event.code === "Space") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      seekTo(seconds + (event.key === "ArrowLeft" ? -5 : 5));
    } else if (event.key.toLowerCase() === "f") {
      event.preventDefault();
      void toggleFullscreen();
    } else if (event.key.toLowerCase() === "c") {
      captionsVisible = !captionsVisible;
      closeLookup();
      if (!youtubeId) wake();
    }
  }
  function audio() {
    if (video) {
      video.volume = volume;
      video.muted = muted;
    }
    wake();
  }
  let stopPointer = () => {};
  onMount(() => {
    stopPointer = platform.onEvent("player-pointer-activity", (payload) => {
      if (!youtubeId || !stage) return;
      const point = (payload as { data?: { x: number; y: number } }).data;
      const box = stage.getBoundingClientRect();
      if (
        point &&
        point.x >= box.left &&
        point.x <= box.right &&
        point.y >= box.top &&
        point.y <= box.bottom
      )
        wake();
    });
    wake();
    void session.load();
    window.addEventListener("pagehide", checkpoint);
  });
  onDestroy(() => {
    checkpoint();
    alive = false;
    stopPointer();
    session.destroy();
    clearTimeout(hideTimer);
    window.removeEventListener("pagehide", checkpoint);
  });
  let workspace: HTMLDivElement | null = $state(null);
  animateContentShift(
    () => !!selected && !compact,
    () => workspace?.querySelector<HTMLElement>(".watch-column") ?? null,
  );
</script>

<svelte:window
  onkeydown={onKey}
  onfullscreenchange={() => {
    fullscreen = document.fullscreenElement === stage;
    closeLookup(false);
    if (!youtubeId) wake();
  }}
/>
<div bind:this={workspace} class="watch-workspace" class:analysis-open={!!selected && !compact}>
  <div class="watch-column">
    <Button variant="ghost" class="back" onclick={onBack}><ArrowLeft size={16} /> Back</Button>
    {#if session.error}<p class="type-body text-destructive" role="alert" data-testid="watch-error">
        {session.error}
      </p>{/if}
    <div
      bind:this={stage}
      class="stage"
      class:controls-visible={showControls}
      class:youtube-embed={!!youtubeId}
      class:cursor-hidden={fullscreen && !showControls}
      data-testid="watch-stage"
      onpointermove={wake}
      onfocusin={wake}
      ondblclick={(event) => {
        if (
          !(event.target as HTMLElement).closest(
            "button,input,[data-testid=caption-definition],[data-testid=analysis-panel]",
          )
        )
          void toggleFullscreen();
      }}
      role="region"
      aria-label="Video player"
    >
      {#if youtubeId}<YouTubeCaptionControls
          {session}
          visible={showControls}
          {fullscreen}
          bind:open={menuOpen}
          bind:captionsVisible
          onToggleFullscreen={() => void toggleFullscreen()}
        />{/if}
      {#if youtubeId && !session.loading}
        <YouTubePlayer
          id={youtubeId}
          title={session.title || "YouTube video"}
          start={session.start}
          events={{
            onTime: (time: number, total?: number) => onTime(time, total),
            onState: (value: boolean) => {
              const wasPlaying = playing;
              playing = value;
              if (value && !wasPlaying) wake();
            },
            onError: (message: string) => (session.error = message),
            onSave: (time: number, total?: number) => void session.save(time, total ?? duration),
            onControls: (next: PlaybackControls | undefined) => {
              controls = next;
              ready = !!next;
            },
          }}
        />
      {:else if !youtubeId}
        <video
          bind:this={video}
          data-testid="video"
          playsinline
          preload="metadata"
          src={session.source?.url}
          onloadedmetadata={() => {
            if (video) {
              duration = Number.isFinite(video.duration) ? video.duration : 0;
              video.currentTime = Math.min(session.start, duration);
              seconds = video.currentTime;
              lastSaved = seconds;
              ready = true;
              audio();
            }
          }}
          ontimeupdate={() => onTime()}
          onplay={() => {
            playing = true;
            session.error = "";
            wake();
          }}
          onpause={() => {
            playing = false;
            checkpoint();
          }}
          onended={() => {
            playing = false;
            checkpoint();
          }}
          onerror={() => {
            if (session.source)
              session.error =
                "This video could not be played. Its codecs may not be supported by this player.";
          }}
          onclick={() => {
            if (selected) closeLookup();
            else togglePlay();
          }}
        >
          <track kind="captions" />
        </video>
      {/if}
      {#if !session.source && !youtubeId}<p class="stage-message">
          {session.error || (session.loading ? "Opening video…" : "Video unavailable.")}
        </p>{/if}
      <CaptionOverlay
        {activePrimary}
        {activeSecondary}
        {selected}
        {compact}
        {selectedCaption}
        settingsOpen={youtubeSettingsOpen}
        {stage}
        source={lookupSource}
        onToken={analyzeCaption}
        onClose={() => closeLookup()}
        onExpand={() => (compact = false)}
      />
      {#if !youtubeId}<LocalPlayerControls
          {session}
          visible={showControls}
          {ready}
          {playing}
          {seconds}
          {duration}
          bind:volume
          bind:muted
          {fullscreen}
          bind:open={menuOpen}
          bind:captionsVisible
          onTogglePlay={togglePlay}
          onSeek={seekTo}
          onVolumeChange={audio}
          onToggleFullscreen={() => void toggleFullscreen()}
        />{/if}
      {#if fullscreen}<AnalysisSidebar
          analysis={compact ? null : selected}
          source={lookupSource}
          fullHeight
          onClose={() => closeLookup()}
          testId="watch-analysis"
        />{/if}
    </div>
    <h1 class="video-title font-[family-name:var(--font-mixed)]" data-testid="watch-title">
      <MediaTitle text={session.title || "Video"} />
    </h1>
    <TranscriptPanel
      {session}
      {youtubeId}
      {seconds}
      source={lookupSource}
      {menuOpen}
      onSeek={seekTo}
      onAnalyze={analyze}
      onOpenSettings={() => {
        menuOpen = true;
        wake();
      }}
    />
  </div>
</div>
{#if !fullscreen}<AnalysisSidebar
    analysis={compact ? null : selected}
    source={lookupSource}
    fullHeight
    onClose={() => closeLookup()}
    testId="watch-analysis"
  />{/if}

<style>
  .watch-workspace {
    height: 100%;
    overflow: auto;
    padding: 24px 24px 16px;
  }
  .watch-column {
    display: flex;
    flex-direction: column;
    height: 100%;
    max-width: min(920px, calc(var(--app-height) * 0.42 * 16 / 9));
    margin: auto;
    min-height: 650px;
  }
  :global(.back) {
    align-self: flex-start;
    margin-bottom: 16px;
  }
  .stage {
    --watch-controls-offset: 32px;
    position: relative;
    flex-shrink: 0;
    width: 100%;
    aspect-ratio: 16/9;
    background: black;
    border-radius: 12px;
    overflow: hidden;
  }
  .stage.controls-visible {
    --watch-controls-offset: 82px;
  }
  .stage.youtube-embed.controls-visible {
    --watch-controls-offset: 104px;
  }
  video {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .stage-message {
    position: absolute;
    top: 50%;
    width: 100%;
    padding: 20px;
    text-align: center;
    color: #bbb;
    transform: translateY(-50%);
  }
  .stage:fullscreen {
    width: 100%;
    height: 100%;
    border-radius: 0;
    aspect-ratio: auto;
  }
  .stage.cursor-hidden,
  .stage.cursor-hidden video {
    cursor: none;
  }
  .video-title {
    font-size: 20px;
    font-weight: 500;
    margin: 16px 0 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex-shrink: 0;
  }
  @media (min-width: 1100px) {
    .watch-workspace.analysis-open {
      padding-right: 524px;
    }
  }
  @media (max-width: 600px) {
    .watch-workspace {
      padding: 16px 12px;
    }
    .watch-column {
      min-height: 550px;
    }
    .video-title {
      font-size: 16px;
    }
  }
</style>
