export type ResumeEntry = {
  id?: number;
  youtubeId?: string;
  title: string;
  displayTitle?: string;
  channel?: string;
  seconds: number;
  duration: number;
  watchedAt?: number | null;
  thumbnailUrl?: string | null;
};
export function recentVideo(local: ResumeEntry[], youtube: ResumeEntry[]): ResumeEntry | undefined {
  const latest = [
    ...local.filter((item) => item.watchedAt != null && item.seconds > 0),
    ...youtube.filter((item) => item.seconds > 0),
  ].sort((a, b) => (b.watchedAt ?? 0) - (a.watchedAt ?? 0))[0];
  // Allow one second for rounded durations and the final playback checkpoint.
  return latest && !(latest.duration > 0 && latest.seconds >= latest.duration - 1) ? latest : undefined;
}
export function watchLink(item: ResumeEntry) {
  return item.youtubeId ? `#/watch?v=${encodeURIComponent(item.youtubeId)}` : `#/watch?id=${item.id}`;
}
export { formatTime } from "../video/time";
