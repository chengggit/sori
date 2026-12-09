import { platform } from "../../platform";
import type { VideoSummary } from "./commands";

/** Protocol URL for a managed thumbnail file (auto frame or custom cover). */
export function managedThumbnailUrl(
  thumbnailUrl: string | null | undefined,
  kind: "video" | "document",
): string {
  const basename = thumbnailUrl?.split(/[\\/]/).pop();
  return basename ? `sori-thumbnail://${kind}/${basename}` : "";
}

/** Loads prepared metadata for one local video. Null means no usable reply. */
export async function loadVideoThumbnail(id: number): Promise<VideoSummary | null> {
  const reply = await platform.invoke<VideoSummary>("video:thumbnail", { id });
  return reply.ok && reply.data?.id === id ? reply.data : null;
}

/**
 * Serializes thumbnail jobs and drops duplicate waiting requests unless the
 * caller forces a retry. Callers own which ids to request, how results are
 * merged and whether an id may be retried.
 */
export class ThumbnailQueue {
  private queue: number[] = [];
  private running = false;
  private active = true;
  constructor(
    private readonly handle: (id: number, thumbnail: VideoSummary) => void,
    private readonly shouldLoad: (id: number) => boolean = () => true,
  ) {}
  request(id: number, force = false) {
    if (!this.active || (!force && this.queue.includes(id))) return;
    this.queue.push(id);
    void this.drain();
  }
  cancel() {
    this.active = false;
    this.queue = [];
  }
  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.active && this.queue.length) {
        const id = this.queue.shift()!;
        if (!this.shouldLoad(id)) continue;
        const thumbnail = await loadVideoThumbnail(id);
        if (!this.active) return;
        if (thumbnail) this.handle(id, thumbnail);
      }
    } finally {
      this.running = false;
    }
  }
}
