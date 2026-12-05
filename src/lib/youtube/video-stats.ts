const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const relative = new Intl.RelativeTimeFormat("en", { numeric: "always" });
const koreanUnits = {
  분: "minute",
  시간: "hour",
  일: "day",
  주: "week",
  개월: "month",
  년: "year",
} as const;
function koreanRelativeLabel(date: string) {
  const text = date.trim();
  if (text === "방금 전") return "Just now";
  if (text === "어제") return "Yesterday";
  if (text === "오늘") return "Today";
  const match = /^(\d+)\s*(분|시간|일|주|개월|년)\s*전$/.exec(text);
  if (!match) return "";
  return relative.format(-Number(match[1]), koreanUnits[match[2] as keyof typeof koreanUnits]);
}
export function viewLabel(count: number | null | undefined) {
  return count != null && Number.isFinite(count) && count >= 0 ? `${compact.format(count)} views` : "";
}
export function postedLabel(date: string | null | undefined, now = Date.now()) {
  const timestamp = date ? Date.parse(date) : NaN;
  if (!Number.isFinite(timestamp)) {
    // Uploads playlists and search results provide a relative label instead.
    const korean = date ? koreanRelativeLabel(date) : "";
    return korean || (date && /(ago|just now)$/i.test(date) ? date : "");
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
