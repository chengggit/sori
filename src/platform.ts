import type { Command, DesktopBridge } from "./bridge";
import type { Response } from "./envelope";

/** Keeps Electron integration behind a typed renderer interface. */
export interface Platform {
  invoke<T>(command: Command, payload?: Record<string, unknown>): Promise<Response<T>>;
  onEvent(event: string, listener: (payload: unknown) => void): () => void;
}

function bridge(): DesktopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { sori?: DesktopBridge }).sori;
}

function failed<T>(cause: unknown): Response<T> {
  return {
    ok: false,
    data: null,
    error: cause instanceof Error ? cause.message : String(cause),
  };
}

async function native<T>(call: () => Promise<T>): Promise<Response<T>> {
  try {
    return { ok: true, data: await call(), error: "" };
  } catch (cause) {
    return failed(cause);
  }
}

function replied<T>(call: () => Promise<Response<T>>): Promise<Response<T>> {
  return call().catch((cause) => failed(cause));
}

const desktopPlatform: Platform = {
  async invoke<T>(command: Command, payload: Record<string, unknown> = {}) {
    const host = bridge();
    if (!host) return { ok: false, data: null, error: "Desktop bridge unavailable." };
    switch (command) {
      case "dictionary:view":
        return replied(() => host.invoke<Response<T>>("dictionary:view", payload));
      case "app:ping":
        return replied(() => host.invoke<Response<T>>("app:ping"));
      case "dev:emit":
        return replied(() => host.invoke<Response<T>>("dev:emit", payload));
      case "dialog:openDocument":
        return native(() => host.invoke<T>("dialog:openDocument"));
      case "dialog:openImage":
        return native(() => host.invoke<T>("dialog:openImage"));
      case "dialog:openTranscript":
        return native(() => host.invoke<T>("dialog:openTranscript"));
      case "dialog:openVocabulary":
        return native(() => host.invoke<T>("dialog:openVocabulary"));
      case "dialog:openVideo":
        return native(() => host.invoke<T>("dialog:openVideo"));
      case "vocabulary:export":
        return native(() => host.invoke<T>("vocabulary:export", payload));
      case "video:expose":
        return native(() => host.invoke<T>("video:expose", payload.path));
      case "video:release":
        return native(() => host.invoke<T>("video:release", payload.id));
      case "video:probe":
        return native(() => host.invoke<T>("video:probe", payload.id));
      case "video:track":
        return native(() => host.invoke<T>("video:track", payload.id, payload.index));
      case "video:attach":
        return native(() => host.invoke<T>("video:attach", payload.id));
      case "shell:openExternal":
        return native(() => host.invoke<T>("shell:openExternal", payload.url));
      case "dictionaries:download":
        return native(() => host.invoke<T>("dictionaries:download", payload));
      case "dictionaries:cancelDownload":
        return native(() => host.invoke<T>("dictionaries:cancelDownload", payload));
      case "dictionaries:remove":
        return native(() => host.invoke<T>("dictionaries:remove", payload));
      case "analyzeText":
        return replied(() => host.invoke<Response<T>>("core:invoke", command, payload));
      case "youtube:captionTracks":
        return native(() => host.invoke<T>("captions:tracks", payload));
      case "youtube:fetchTranscript":
        return native(() => host.invoke<T>("captions:fetch", payload));
      case "youtube:embedSettings":
        return native(() => host.invoke<T>("youtube:embedSettings"));
      default:
        return replied(() => host.invoke<Response<T>>("core:invoke", command, payload));
    }
  },
  onEvent(event, listener) {
    const host = bridge();
    if (!host) return () => {};
    return host.onEvent("core:event", (payload) => {
      if ((payload as { name?: string })?.name === event) listener(payload);
    });
  },
};

/** Browser implementation placeholder: native-only commands stay unavailable. */
const webPlatform: Platform = {
  invoke() {
    return Promise.resolve({
      ok: false,
      data: null,
      error: "Desktop bridge unavailable in browser mode.",
    });
  },
  onEvent() {
    return () => {};
  },
};

export const platform: Platform = bridge() ? desktopPlatform : webPlatform;
