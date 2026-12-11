<script lang="ts">
  import { ArrowDownWideNarrow, FolderOpen, FileText, Film, Plus, Search } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Sheet from "$lib/components/ui/sheet";
  import MediaCard from "$lib/library/MediaCard.svelte";
  import { LibraryModel } from "$lib/library/state.svelte";
  import {
    loadLibrarySort,
    saveLibrarySort,
    sortDocuments,
    sortVideos,
    type LibrarySort,
  } from "$lib/library/sort";
  import {
    addDocument,
    importDocument,
    readDocument,
    removeDocument,
    removeDocumentThumbnail,
    removeVideo,
    removeVideoThumbnail,
    renameDocument,
    renameVideo,
    setDocumentThumbnail,
    setVideoThumbnail,
    updateDocument,
    importVideo,
    type DocumentSummary,
    type VideoSummary,
  } from "$lib/library/commands";
  import { openVideoPicker } from "$lib/video/commands";
  import { displayTitle, normalizeDisplayText } from "$lib/text";
  import { platform } from "../platform";

  const library = new LibraryModel();
  let query = $state("");
  let sort = $state<LibrarySort>(loadLibrarySort());
  let editorOpen = $state(false);
  let editing = $state<DocumentSummary | null>(null);
  let draftTitle = $state("");
  let draftText = $state("");
  let removal = $state<{ item: DocumentSummary | VideoSummary; video: boolean } | null>(null);
  let removalOpen = $state(false);
  let renaming = $state<{ item: DocumentSummary | VideoSummary; video: boolean } | null>(null);
  let renameOpen = $state(false);
  let renameTitle = $state("");
  let renameField = $state<HTMLInputElement | null>(null);
  let titleField = $state<HTMLInputElement | null>(null);
  let searchField = $state<HTMLInputElement | null>(null);
  const search = $derived(normalizeDisplayText(query.trim()).toLocaleLowerCase());
  const sortLabel = $derived(sort === "recent" ? "Newest first" : "Title A–Z");
  const documents = $derived(
    sortDocuments(
      library.documents.filter((item) =>
        normalizeDisplayText(item.title).toLocaleLowerCase().includes(search),
      ),
      sort,
    ),
  );
  const videos = $derived(
    sortVideos(
      library.videos.filter((item) =>
        normalizeDisplayText(`${displayTitle(item.title)} ${item.title}`)
          .toLocaleLowerCase()
          .includes(search),
      ),
      sort,
    ),
  );
  function toggleSort() {
    sort = sort === "recent" ? "title" : "recent";
    saveLibrarySort(sort);
  }

  onMount(() => {
    void library.load();
    const unsubscribe = platform.onEvent("library-changed", () => void library.load());
    return () => {
      library.dispose();
      unsubscribe();
    };
  });
  function openImport() {
    editing = null;
    draftTitle = "";
    draftText = "";
    library.error = "";
    editorOpen = true;
  }
  async function edit(item: DocumentSummary) {
    const success = await library.run(async () => {
      const reply = await readDocument(item.id);
      if (reply.ok && reply.data) {
        editing = item;
        draftTitle = normalizeDisplayText(item.title);
        draftText = reply.data.content;
        editorOpen = true;
      }
      return reply;
    });
    if (!success) searchField?.focus();
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!draftText.trim() || (editing && !draftTitle.trim())) return;
    const success = await library.run(() =>
      editing ? updateDocument(editing.id, draftTitle, draftText) : addDocument(draftTitle, draftText),
    );
    if (success) {
      editorOpen = false;
      query = "";
    }
  }
  async function chooseFile() {
    let imported = false;
    const success = await library.run(async () => {
      const picked = await platform.invoke<string | null>("dialog:openDocument");
      if (!picked.ok || !picked.data) return picked;
      const reply = await importDocument(picked.data);
      imported = reply.ok;
      return reply;
    });
    if (success && imported) {
      editorOpen = false;
      query = "";
    }
  }
  async function chooseVideo() {
    const success = await library.run(async () => {
      const picked = await openVideoPicker();
      return picked.ok && picked.data ? importVideo(picked.data) : picked;
    });
    if (success) query = "";
  }
  async function chooseThumbnail(item: DocumentSummary | VideoSummary, video: boolean) {
    await library.run(async () => {
      const picked = await platform.invoke<string | null>("dialog:openImage");
      if (!picked.ok || !picked.data) return picked;
      return video
        ? setVideoThumbnail(item.id, picked.data)
        : setDocumentThumbnail(item.id, picked.data);
    });
  }
  async function removeThumbnail(item: DocumentSummary | VideoSummary, video: boolean) {
    await library.run(() => (video ? removeVideoThumbnail(item.id) : removeDocumentThumbnail(item.id)));
  }
  function requestRemoval(item: DocumentSummary | VideoSummary, video: boolean) {
    library.error = "";
    removal = { item, video };
    removalOpen = true;
  }
  async function confirmRemoval() {
    if (!removal) return;
    const { item, video } = removal;
    if (await library.run(() => (video ? removeVideo(item.id) : removeDocument(item.id))))
      removalOpen = false;
  }
  function requestRename(item: DocumentSummary | VideoSummary, video: boolean) {
    library.error = "";
    renaming = { item, video };
    renameTitle = normalizeDisplayText(video ? displayTitle(item.title) : item.title);
    renameOpen = true;
  }
  async function saveRename(event: SubmitEvent) {
    event.preventDefault();
    if (!renaming || !renameTitle.trim()) return;
    const target = renaming;
    const success = await library.run(() =>
      target.video
        ? renameVideo(target.item.id, renameTitle)
        : renameDocument(target.item.id, renameTitle),
    );
    if (success) renameOpen = false;
  }
  function restoreFocus(event: Event) {
    event.preventDefault();
    searchField?.focus();
  }
</script>

<div class="library-page">
  <div class="library-toolbar">
    <div class="relative max-w-[560px] min-w-[200px] flex-1">
      <Search
        class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        size={16}
      />
      <Input
        bind:ref={searchField}
        class="h-[38px] rounded-xl pl-9 font-[family-name:var(--font-mixed)]"
        placeholder="Search your library"
        aria-label="Search your library"
        bind:value={query}
      />
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        variant="outline"
        onclick={toggleSort}
        data-testid="library-sort"
        aria-label={`Library sort: ${sortLabel}. Activate to switch to ${sort === "recent" ? "Title A–Z" : "Newest first"}.`}
      >
        <ArrowDownWideNarrow size={15} />{sortLabel}
      </Button>
      <Button variant="outline" disabled={library.busy} onclick={openImport} data-testid="import-text">
        <Plus size={15} />Import text
      </Button>
      <Button
        variant="outline"
        disabled={library.busy}
        onclick={chooseVideo}
        data-testid="import-video"
      >
        <Film size={15} />Import video
      </Button>
    </div>
  </div>
  {#if library.error && !editorOpen && !removalOpen && !renameOpen}<p
      class="text-sm text-destructive"
      data-testid="library-error"
      role="alert"
    >
      {library.error}
      <button type="button" class="underline" onclick={() => library.load()}>Retry</button>
    </p>{/if}
  {#if library.loading}<p role="status" class="text-sm text-muted-foreground">
      Loading library…
    </p>{:else}
    {#if !search || documents.length}
      <section aria-labelledby="texts-title">
        <h2 id="texts-title" class="shelf-title" data-testid="text-count">
          Documents <span>{documents.length}</span>
        </h2>
        {#if documents.length}
          <ul class="document-shelf" data-testid="document-list">
            {#each documents as item (item.id)}<li>
                <MediaCard
                  {item}
                  busy={library.busy}
                  onRename={() => requestRename(item, false)}
                  onEdit={item.pdf ? undefined : () => edit(item)}
                  onSetThumbnail={() => chooseThumbnail(item, false)}
                  onRemoveThumbnail={() => removeThumbnail(item, false)}
                  onRemove={() => requestRemoval(item, false)}
                />
              </li>{/each}
          </ul>
        {:else}<div class="empty-state" data-testid="empty-texts">
            <FileText size={32} aria-hidden="true" />
            <h3>No documents yet</h3>
            <p>Import a TXT or PDF file, or paste text to start reading.</p>
          </div>{/if}
      </section>
    {/if}
    {#if !search || videos.length}
      <section aria-labelledby="videos-title">
        <h2 id="videos-title" class="shelf-title">Videos <span>{videos.length}</span></h2>
        {#if videos.length}
          <ul class="video-shelf" data-testid="video-list">
            {#each videos as item (item.id)}<li>
                <MediaCard
                  {item}
                  video
                  busy={library.busy}
                  onRename={() => requestRename(item, true)}
                  onSetThumbnail={() => chooseThumbnail(item, true)}
                  onRemoveThumbnail={() => removeThumbnail(item, true)}
                  onRemove={() => requestRemoval(item, true)}
                />
              </li>{/each}
          </ul>
        {:else}<div class="empty-state" data-testid="empty-videos">
            <Film size={32} aria-hidden="true" />
            <h3>No videos yet</h3>
            <p>Import a local video to start watching.</p>
          </div>{/if}
      </section>
    {/if}
    {#if search && !documents.length && !videos.length}<p role="status" class="empty-shelf">
        No matching items. Try another title.
      </p>{/if}
  {/if}
</div>

<Sheet.Root
  bind:open={editorOpen}
  onOpenChange={(open) => {
    if (!open) library.error = "";
  }}
>
  <Sheet.Content
    onOpenAutoFocus={(event: Event) => {
      event.preventDefault();
      titleField?.focus();
    }}
    onCloseAutoFocus={restoreFocus}
    showCloseButton={false}
    overlayProps={{ style: "backdrop-filter: none;" }}
    class="h-[520px] max-h-[calc(var(--app-height)-3rem)] w-[calc(100%-3rem)] max-w-[560px] gap-0 rounded-[20px] border-0 bg-card p-5 shadow-none"
    data-testid="import-panel"
  >
    <Sheet.Header class="mb-3 shrink-0 gap-0 p-0">
      <Sheet.Title class="text-lg font-semibold">
        {editing ? "Edit document" : "Import text or PDF"}
      </Sheet.Title>
      <Sheet.Description class="sr-only">
        {editing
          ? "Update the title or text. Changing the text resets its reading progress."
          : "Choose a text or PDF file, or paste Korean text to import."}
      </Sheet.Description>
    </Sheet.Header>
    <form class="flex min-h-0 flex-1 flex-col gap-3" onsubmit={save}>
      {#if !editing}
        <Button
          type="button"
          variant="outline"
          class="h-[38px] shrink-0 self-start bg-transparent px-3 text-xs shadow-none"
          onclick={chooseFile}
          disabled={library.busy}
          data-testid="choose-file"
        >
          <FolderOpen size={16} />Choose a text or PDF file
        </Button>
      {/if}
      <label class="flex shrink-0 flex-col gap-1.5 text-sm font-medium">
        <span>Title</span>
        <Input
          bind:ref={titleField}
          aria-label="Title"
          placeholder="Title"
          class="h-[38px] rounded-xl font-[family-name:var(--font-mixed)] font-normal"
          bind:value={draftTitle}
          disabled={library.busy}
        />
      </label>
      <label class="flex min-h-0 flex-1 flex-col gap-1.5 text-sm font-medium">
        <span>Text</span>
        <textarea
          aria-label="Text"
          class="[field-sizing:fixed] max-h-none min-h-16 flex-1 rounded-xl border border-border bg-input p-3 font-[family-name:var(--font-mixed)] text-[15px] font-normal outline-none placeholder:text-muted-foreground"
          placeholder="Paste or type Korean text"
          bind:value={draftText}
          disabled={library.busy}></textarea>
      </label>
      {#if library.error}<p role="alert" class="shrink-0 text-sm text-destructive">
          {library.error}
        </p>{/if}
      <div class="mt-0.5 flex shrink-0 justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          class="h-[38px] bg-transparent px-4 text-xs shadow-none"
          disabled={library.busy}
          onclick={() => (editorOpen = false)}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="default"
          class="h-[38px] px-4 text-xs"
          disabled={library.busy || !draftText.trim() || (!!editing && !draftTitle.trim())}
          data-testid="save-document"
        >
          {library.busy ? "Saving…" : editing ? "Save changes" : "Import text"}
        </Button>
      </div>
    </form>
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root
  bind:open={removalOpen}
  onOpenChange={(open) => {
    if (!open) library.error = "";
  }}
>
  <Sheet.Content
    onCloseAutoFocus={restoreFocus}
    class="max-w-[500px] gap-0 rounded-2xl border-0 pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    data-testid={removal?.video ? "delete-video-confirm" : "delete-confirm"}
  >
    <Sheet.Header>
      <Sheet.Title>{removal?.video ? "Remove video" : "Delete text"}</Sheet.Title><Sheet.Description>
        {removal?.video
          ? `Remove “${normalizeDisplayText(displayTitle(removal.item.title))}” from your library? The video file stays on disk.`
          : `Delete “${normalizeDisplayText(removal?.item.title ?? "")}” from your library?`}
      </Sheet.Description>
    </Sheet.Header>
    <div class="space-y-4 px-5 pb-5">
      {#if library.error}<p role="alert" class="text-sm text-destructive">{library.error}</p>{/if}
      <div class="flex justify-end gap-2">
        <Button variant="outline" disabled={library.busy} onclick={() => (removalOpen = false)}>
          Cancel
        </Button><Button variant="destructive" disabled={library.busy} onclick={confirmRemoval}>
          {removal?.video ? "Remove" : "Delete"}
        </Button>
      </div>
    </div>
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root
  bind:open={renameOpen}
  onOpenChange={(open) => {
    if (!open) library.error = "";
  }}
>
  <Sheet.Content
    onOpenAutoFocus={(event: Event) => {
      event.preventDefault();
      renameField?.focus();
      renameField?.select();
    }}
    onCloseAutoFocus={restoreFocus}
    class="max-w-[500px] gap-0 rounded-2xl border-0 pb-0"
    overlayProps={{ style: "backdrop-filter:none;" }}
    data-testid="rename-dialog"
  >
    <Sheet.Header>
      <Sheet.Title>Rename</Sheet.Title><Sheet.Description>
        {renaming?.video
          ? `Rename “${normalizeDisplayText(displayTitle(renaming.item.title))}”? This changes only the title shown in your library. The video file on disk is not renamed.`
          : `Rename “${normalizeDisplayText(renaming?.item.title ?? "")}”? This changes only the title shown in your library. The file on disk is not renamed.`}
      </Sheet.Description>
    </Sheet.Header>
    <form class="space-y-4 px-5 pb-5" onsubmit={saveRename}>
      <label class="flex flex-col gap-1.5 text-sm font-medium">
        <span>New title</span>
        <Input
          bind:ref={renameField}
          aria-label="New title"
          data-testid="rename-title"
          class="h-[38px] rounded-xl font-[family-name:var(--font-mixed)] font-normal"
          bind:value={renameTitle}
          disabled={library.busy}
        />
      </label>
      {#if library.error}<p role="alert" class="text-sm text-destructive">{library.error}</p>{/if}
      <div class="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={library.busy}
          onclick={() => (renameOpen = false)}
        >
          Cancel
        </Button><Button
          type="submit"
          variant="default"
          disabled={library.busy || !renameTitle.trim()}
          data-testid="rename-save"
        >
          Save
        </Button>
      </div>
    </form>
  </Sheet.Content>
</Sheet.Root>

<style>
  .library-page {
    display: flex;
    flex-direction: column;
    gap: 26px;
  }
  .library-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: -10px;
  }
  .shelf-title {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 18px;
    line-height: 1.2;
    font-weight: 600;
    margin-bottom: 10px;
  }
  .shelf-title span {
    font-size: 12px;
    font-weight: 400;
    color: var(--muted-foreground);
  }
  .document-shelf,
  .video-shelf {
    display: grid;
    gap: 26px 20px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 180px), 220px));
    list-style: none;
    padding: 0;
  }
  .video-shelf {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 340px));
  }
  .empty-shelf {
    padding: 16px 0;
    font-size: 14px;
    color: var(--muted-foreground);
  }
  .empty-state {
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
  .empty-state h3 {
    font-weight: 600;
    color: var(--foreground);
  }
  .empty-state p {
    font-size: 14px;
  }
  @media (max-width: 600px) {
    .document-shelf {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px 14px;
    }
    .video-shelf {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
