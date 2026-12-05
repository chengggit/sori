import { fetchVideoDetails, type VideoDisplayDetails } from "./commands";

const cache = new Map<string, Promise<VideoDisplayDetails | null>>();
const pending = new Map<string, (details: VideoDisplayDetails | null) => void>();
let scheduled = false;

/** Visible avatars share batched requests and a bounded session cache. */
export function videoDetails(id: string): Promise<VideoDisplayDetails | null> {
  const known = cache.get(id);
  if (known) return known;
  const result = new Promise<VideoDisplayDetails | null>((resolve) => pending.set(id, resolve));
  cache.set(id, result);
  if (!scheduled) {
    scheduled = true;
    setTimeout(() => void flush(), 0);
  }
  return result;
}

async function flush() {
  const batch = [...pending].slice(0, 50);
  batch.forEach(([id]) => pending.delete(id));
  try {
    const reply = await fetchVideoDetails(batch.map(([id]) => id));
    for (const [id, resolve] of batch) {
      const details = reply.ok ? reply.data?.[id] : null;
      if (!details) cache.delete(id);
      resolve(details ?? null);
    }
  } catch {
    for (const [id, resolve] of batch) {
      cache.delete(id);
      resolve(null);
    }
  } finally {
    while (cache.size > 300) cache.delete(cache.keys().next().value!);
    scheduled = pending.size > 0;
    if (scheduled) setTimeout(() => void flush(), 0);
  }
}
