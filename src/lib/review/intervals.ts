export type ReviewIntervals = {
  again: number;
  hard: number;
  good: number;
  easy: number;
};

export function formatInterval(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return "< 1m";
  if (seconds < 3_600) return `${Math.max(1, Math.round(seconds / 60))}m`;
  if (seconds < 86_400) return `${Math.max(1, Math.round(seconds / 3_600))}h`;
  return `${Math.max(1, Math.round(seconds / 86_400))}d`;
}
