const videoId = /^[\w-]{11}$/;

export function parseYouTubeLink(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    let id: string | null = null;
    if (url.hostname === "youtu.be") {
      id = url.pathname.slice(1);
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      id =
        url.pathname === "/watch"
          ? url.searchParams.get("v")
          : (url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)$/)?.[1] ?? null);
    }
    return id && videoId.test(id) ? id : null;
  } catch {
    return null;
  }
}
