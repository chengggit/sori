const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const relative = new Intl.RelativeTimeFormat("en", { numeric: "always" });
export function viewLabel(count: number | null | undefined) {
  return count != null && Number.isFinite(count) && count >= 0 ? `${compact.format(count)} views` : "";
}
export function postedLabel(date: string | null | undefined, now = Date.now()) {
  const timestamp = date ? Date.parse(date) : NaN;
  if (!Number.isFinite(timestamp)) {
    // Uploads playlists provide a relative label instead of a timestamp.
    return date && /(ago|just now)$/i.test(date) ? date : "";
  }
  const seconds = Math.max(0, (now - timestamp) / 1000);
  const units = [
    [31536000, "year"],
    [2592000, "month"],
    [604800, "week"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ] as const;
  for (const [size, unit] of units)
    if (seconds >= size) return relative.format(-Math.floor(seconds / size), unit);
  return "Just now";
}
