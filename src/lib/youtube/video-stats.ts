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
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const week = 7 * day;
const month = 30 * day;
const year = 365 * day;
const koreanAges: Record<string, number> = {
  초: 1_000,
  분: minute,
  시간: hour,
  일: day,
  주: week,
  개월: month,
  달: month,
  년: year,
};
const englishAges: Record<string, number> = {
  second: 1_000,
  minute,
  hour,
  day,
  week,
  month,
  year,
};
const compactAges: Record<string, number> = { s: 1_000, h: hour, d: day, w: week, y: year };

/** Parse ISO dates and the relative labels used by uploads playlists and search. */
export function publishedTimestamp(date: string | null | undefined, now = Date.now()) {
  if (!date) return null;
  const timestamp = Date.parse(date);
  if (Number.isFinite(timestamp)) return timestamp;
  const text = date
    .trim()
    .replace(/^streamed\s+/i, "")
    .replace(/^실시간\s*스트리밍\s*/, "");
  if (/^(just now|today|오늘|방금 전)$/i.test(text)) return now;
  if (/^(yesterday|어제)$/i.test(text)) return now - day;
  const korean = /^(\d+)\s*(초|분|시간|일|주|개월|달|년)\s*전$/.exec(text);
  const english = /^(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago$/i.exec(text);
  const compact = /^(\d+)\s*(s|h|d|w|y)\s*ago$/i.exec(text);
  const amount = Number(korean?.[1] ?? english?.[1] ?? compact?.[1]);
  if (!Number.isFinite(amount)) return null;
  const size = korean
    ? koreanAges[korean[2]]
    : english
      ? englishAges[english[2].toLowerCase()]
      : compactAges[compact![2].toLowerCase()];
  return size ? now - amount * size : null;
}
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
