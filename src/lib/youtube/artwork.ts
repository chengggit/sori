/** YouTube artwork is derived from the video id, never stored by the core. */
export function youtubeThumbnail(id: string, quality: "mqdefault" | "hqdefault" | "maxresdefault") {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${quality}.jpg`;
}
