<script lang="ts">
  import MediaTitle from "$lib/components/media/MediaTitle.svelte";
  import { EllipsisVertical, Film, ImageOff, ImagePlus, PenLine, Pencil, Trash2 } from "@lucide/svelte";
  import MediaHover from "$lib/components/media/MediaHover.svelte";
  import { DropdownMenu } from "bits-ui";
  import { Button } from "$lib/components/ui/button";
  import type { DocumentSummary, VideoSummary } from "./commands";
  import { displayTitle, normalizeDisplayText } from "$lib/text";
  import { formatTime } from "$lib/video/time";
  import { managedThumbnailUrl } from "./thumbnails";
  let {
    item,
    video = false,
    busy = false,
    onRename,
    onEdit,
    onRemove,
    onSetThumbnail,
    onRemoveThumbnail,
  }: {
    item: DocumentSummary | VideoSummary;
    video?: boolean;
    busy?: boolean;
    onRename?: () => void;
    onEdit?: () => void;
    onRemove: () => void;
    onSetThumbnail?: () => void;
    onRemoveThumbnail?: () => void;
  } = $props();
  let failed = $state(false);
  let menuOpen = $state(false);
  let openingDialog = false;
  const isVideoSummary = (value: DocumentSummary | VideoSummary): value is VideoSummary =>
    "duration" in value;
  const media = $derived(isVideoSummary(item) ? item : null);
  const document = $derived(isVideoSummary(item) ? null : item);
  const title = $derived(normalizeDisplayText(media ? displayTitle(item.title) : item.title));
  const thumbnail = $derived(managedThumbnailUrl(item.thumbnailUrl, video ? "video" : "document"));
  $effect(() => {
    // Re-read the thumbnail so a changed source resets the fallback.
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    thumbnail;
    failed = false;
  });
  const progress = $derived(
    media && media.duration > 0
      ? Math.min(100, Math.max(0, (media.seconds / media.duration) * 100))
      : 0,
  );
  const documentProgress = $derived(document ? Math.min(100, Math.max(0, document.position * 100)) : 0);
</script>

<article data-media-focus class="media-card" class:video class:menu-open={menuOpen}>
  <a
    class="open-card"
    href={video ? `#/watch?id=${item.id}` : `#/reader?id=${item.id}`}
    data-testid={`${video ? "open-video" : "open-document"}-${item.id}`}
    aria-label={`Open ${title}`}
  >
    <div class="cover select-none">
      <MediaHover icon={video ? "play" : "book"} active={menuOpen} fit="contain">
        {#if video}
          {#if thumbnail && !failed}<img
              src={thumbnail}
              alt=""
              loading="lazy"
              onerror={() => (failed = true)}
            />{:else}<span class="fallback-film"><Film size={36} aria-hidden="true" /></span>{/if}
        {:else if thumbnail && !failed}<img
            src={thumbnail}
            alt=""
            loading="lazy"
            onerror={() => (failed = true)}
          /><span class="type-badge">{document?.pdf ? "PDF" : "TEXT"}</span>{:else}
          <span class="watermark" aria-hidden="true">
            {normalizeDisplayText(Array.from(title.trim())[0]?.toLocaleUpperCase() ?? "")}
          </span>
          <span class="type-badge">{document?.pdf ? "PDF" : "TEXT"}</span>
        {/if}
      </MediaHover>
      {#if video && media && media.duration > 0}<span
          class="progress-track"
          role="progressbar"
          aria-label={`Progress for ${title}`}
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style:width={`${progress}%`}></span>
        </span>{/if}
      {#if document && document.position > 0}<span
          class="progress-track"
          role="progressbar"
          aria-label={`Reading progress for ${title}`}
          aria-valuenow={Math.round(documentProgress)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style:width={`${documentProgress}%`}></span>
        </span>{/if}
    </div>
    <h3 {title}><MediaTitle text={title} /></h3>
    {#if video && media}<p class="metadata">
        {media.duration > 0
          ? `${media.seconds > 0 ? `${formatTime(media.seconds)} / ` : ""}${formatTime(media.duration)}`
          : media.seconds > 0
            ? `${formatTime(media.seconds)} watched`
            : "Not started"}
      </p>{:else if document && document.position > 0}<p class="metadata">
        {Math.round(documentProgress)}% read
      </p>{/if}
  </a>
  <div class="actions">
    <DropdownMenu.Root bind:open={menuOpen}>
      <DropdownMenu.Trigger disabled={busy}>
        {#snippet child({ props })}<Button
            {...props}
            variant="ghost"
            class="border-0 bg-card shadow-none hover:bg-neutral-hover"
            size="icon-sm"
            aria-label={`Actions for ${title}`}
          >
            <EllipsisVertical size={16} />
          </Button>{/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={5}
          onCloseAutoFocus={(event) => {
            if (openingDialog) {
              event.preventDefault();
              openingDialog = false;
            }
          }}
          class="z-50 min-w-36 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none"
        >
          {#if onRename}<DropdownMenu.Item
              disabled={busy}
              onSelect={() => {
                openingDialog = true;
                onRename?.();
              }}
              class="menu-item"
            >
              <PenLine size={16} />Rename
            </DropdownMenu.Item>{/if}
          {#if onEdit}<DropdownMenu.Item
              disabled={busy}
              onSelect={() => {
                openingDialog = true;
                onEdit?.();
              }}
              class="menu-item"
            >
              <Pencil size={16} />Edit
            </DropdownMenu.Item>{/if}
          {#if onSetThumbnail}<DropdownMenu.Item
              disabled={busy}
              onSelect={() => onSetThumbnail?.()}
              class="menu-item"
            >
              <ImagePlus size={16} />{item.thumbnailUrl ? "Change thumbnail" : "Add thumbnail"}
            </DropdownMenu.Item>{/if}
          {#if onRemoveThumbnail && item.thumbnailUrl?.includes("custom-")}<DropdownMenu.Item
              disabled={busy}
              onSelect={() => onRemoveThumbnail?.()}
              class="menu-item"
            >
              <ImageOff size={16} />Remove thumbnail
            </DropdownMenu.Item>{/if}
          <DropdownMenu.Item
            disabled={busy}
            onSelect={() => {
              openingDialog = true;
              onRemove();
            }}
            class="menu-item text-destructive"
          >
            <Trash2 size={16} />{video ? "Remove" : "Delete"}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>
</article>

<style>
  .media-card {
    position: relative;
    min-width: 0;
  }
  .open-card {
    display: block;
    border-radius: 12px;
  }
  .cover {
    position: relative;
    aspect-ratio: 3 / 4;
    border-radius: 12px;
    overflow: hidden;
    background: var(--hero);
  }
  .video .cover {
    aspect-ratio: 16 / 9;
    background: black;
  }
  .watermark {
    position: absolute;
    right: 16px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 180px;
    font-weight: 300;
    line-height: 1;
    color: var(--dashboard-accent);
    opacity: 0.23;
  }
  .type-badge {
    position: absolute;
    top: 12px;
    left: 12px;
    padding: 2px 8px;
    border-radius: 20px;
    background: var(--card);
    color: var(--dashboard-accent);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.5px;
  }
  .actions {
    position: absolute;
    right: 8px;
    top: 8px;
    z-index: 1;
    opacity: 0;
    transition: opacity 180ms ease;
  }
  .fallback-film {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    color: var(--dashboard-accent);
  }
  .media-card:hover .actions,
  .media-card:focus-within .actions,
  .menu-open .actions {
    opacity: 1;
  }
  h3 {
    margin-top: 8px;
    font-size: 14px;
    font-weight: 500;
    line-height: 1.5;
    font-family: var(--font-mixed);
    word-break: keep-all;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .metadata {
    margin-top: 4px;
    color: var(--muted-foreground);
    font-size: 12px;
  }
  .progress-track {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: 4px;
  }
  .progress-track > span {
    display: block;
    height: 100%;
    background: var(--dashboard-progress);
  }
  :global(.menu-item) {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border-radius: 10px;
    font-size: 12px;
    cursor: pointer;
    outline: none;
  }
  :global(.menu-item[data-highlighted]) {
    background: var(--neutral-hover);
  }
  @media (hover: none) {
    .actions {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .actions {
      transition: none;
    }
  }
</style>
