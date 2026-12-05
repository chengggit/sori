import { loadLibraryState, type DocumentSummary, type VideoSummary } from "./commands";
import { ThumbnailQueue } from "./thumbnails";

/** Library refresh and thumbnail work outlive individual cards, not the page. */
export class LibraryModel {
  documents = $state<DocumentSummary[]>([]);
  videos = $state<VideoSummary[]>([]);
  loading = $state(true);
  busy = $state(false);
  error = $state("");
  private active = true;
  private generation = 0;
  // Tracks work already attempted; it never drives rendering.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  private attempted = new Set<number>();
  private readonly thumbnails = new ThumbnailQueue(
    (_id, thumbnail) => {
      this.videos = this.videos.map((item) => (item.id === thumbnail.id ? thumbnail : item));
    },
    (id) => this.videos.some((item) => item.id === id && (!item.thumbnailUrl || !item.duration)),
  );
  dispose() {
    this.active = false;
    this.generation++;
    this.thumbnails.cancel();
  }
  async load() {
    const generation = ++this.generation;
    const reply = await loadLibraryState();
    if (!this.active || generation !== this.generation) return;
    this.loading = false;
    if (!reply.ok || !reply.data) {
      this.error = reply.error || "Could not load your library.";
      return;
    }
    this.documents = reply.data.documents;
    this.videos = reply.data.videos;
    this.error = reply.data.error;
    this.prepareThumbnails();
  }
  private prepareThumbnails() {
    for (const video of this.videos) {
      if (this.attempted.has(video.id)) continue;
      if (video.thumbnailUrl && video.duration) continue;
      this.attempted.add(video.id);
      this.thumbnails.request(video.id);
    }
  }
  async run(action: () => Promise<{ ok: boolean; error: string }>) {
    if (this.busy) return false;
    this.busy = true;
    this.error = "";
    try {
      const reply = await action();
      if (!reply.ok) {
        this.error = reply.error;
        return false;
      }
      return true;
    } catch (cause) {
      this.error = cause instanceof Error ? cause.message : String(cause);
      return false;
    } finally {
      this.busy = false;
    }
  }
}
