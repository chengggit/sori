import { platform } from "../../platform";

export type YouTubeVideo = {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  publishedAt?: string;
  channelThumbnail?: string;
  viewCount?: number | null;
  durationSeconds?: number | null;
};

export type Subscription = {
  channelId: string;
  title: string;
  // Populated by channel resolution and used by the subscriptions feed.
  uploadsPlaylistId: string;
};

export type FeedFailure = {
  channelId: string;
  channelTitle: string;
  message: string;
};

export function fetchMetadata(id: string) {
  return platform.invoke<{ title: string; channel: string }>("youtube:metadata", { id });
}

type VideoResult = Omit<YouTubeVideo, "thumbnail">;

// Rust returns video identity/metadata. Artwork URLs are derived by the UI,
// as in the Qt client; they are not fields in SearchVideo or FeedVideo.
function withThumbnail(video: VideoResult): YouTubeVideo {
  return {
    ...video,
    thumbnail: `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/maxresdefault.jpg`,
  };
}

export async function searchYouTube(query: string, page = "") {
  const reply = await platform.invoke<{ videos: VideoResult[]; nextPage: string }>("youtube:search", {
    query,
    page,
  });
  return {
    ...reply,
    data: reply.data
      ? {
          videos: reply.data.videos.map(withThumbnail),
          nextPageToken: reply.data.nextPage || undefined,
        }
      : null,
  };
}

export type ChannelSuggestion = {
  channelId: string;
  title: string;
  handle: string | null;
  thumbnail: string | null;
};

export function searchChannels(query: string) {
  return platform.invoke<ChannelSuggestion[]>("youtube:searchChannels", { query });
}

export async function subscriptionFeed() {
  const reply = await platform.invoke<{ videos: VideoResult[]; failures?: FeedFailure[] }>(
    "youtube:feed",
  );
  return {
    ...reply,
    data: reply.data
      ? {
          ...reply.data,
          videos: reply.data.videos.map(withThumbnail),
          failures: reply.data.failures ?? [],
        }
      : null,
  };
}

/** A single, non-blocking summary for channels that could not be refreshed at all. */
export function feedFailureNotice(failures: FeedFailure[]) {
  const first = failures[0];
  if (!first) return "";
  const subject =
    failures.length === 1
      ? `${first.channelTitle || "A subscribed channel"} could not be refreshed.`
      : `${failures.length} subscribed channels could not be refreshed.${
          first.channelTitle ? ` ${first.channelTitle}:` : ""
        }`;
  return `${subject} ${first.message}`.trim();
}

export function addSubscription(input: string) {
  return platform.invoke<null>("youtube:addSubscription", { input });
}

export function removeSubscription(id: string) {
  return platform.invoke<null>("youtube:removeSubscription", { id });
}

export function subscriptions() {
  return platform.invoke<Subscription[]>("youtube:subscriptions");
}

export function saveYouTubeProgress(
  id: string,
  title: string,
  channel: string,
  seconds: number,
  duration: number,
) {
  return platform.invoke<null>("youtube:saveProgress", { id, title, channel, seconds, duration });
}

export type CaptionTrack = { id: string; language: string; label: string; generated: boolean };
export type CaptionData = { language: string; cues: import("$lib/video/subtitles").SubtitleCue[] };
export function captionTracks(id: string) {
  return platform.invoke<{ tracks: CaptionTrack[] }>("youtube:captionTracks", { id });
}
export function youtubeEmbedSettings() {
  return platform.invoke<boolean>("youtube:embedSettings");
}

export function fetchTranscript(id: string, language = "ko", generated?: boolean) {
  return platform.invoke<CaptionData>("youtube:fetchTranscript", { id, language, generated });
}

export function readTranscript(id: string) {
  return platform.invoke<unknown>("youtube:transcript", { id });
}

export function channelProfiles(ids: string[]) {
  return platform.invoke<Record<string, string>>("youtube:channelProfiles", { ids });
}

export type VideoDisplayDetails = {
  channelThumbnail?: string | null;
  viewCount?: number | null;
  publishedAt?: string | null;
};
export function fetchVideoDetails(ids: string[]) {
  return platform.invoke<Record<string, VideoDisplayDetails>>("youtube:videoDetails", { ids });
}
