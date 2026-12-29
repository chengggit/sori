const { app, BrowserWindow, dialog, shell } = require("electron");
const { execFile } = require("node:child_process");
const { stat, readFile, writeFile } = require("node:fs/promises");
const { basename, join } = require("node:path");
const { promisify } = require("node:util");
const { toolPath } = require("./runtime.cjs");
const { checkForUpdates } = require("./updates.cjs");
const {
  exposeVideo,
  releaseVideo,
  releaseVideos,
  currentMedia,
  videoExtensions,
  textCodecs,
  subtitleLimit,
} = require("./media.cjs");
const run = promisify(execFile);

function ffprobeError(error) {
  return new Error(
    error?.code === "ENOENT"
      ? "Install FFprobe to inspect embedded tracks."
      : "FFprobe could not read this file’s track information.",
    { cause: error },
  );
}

module.exports = function registerIpc(handle, native) {
  require("./dictionary-view.cjs")(handle);
  const captions = require("./captions.cjs");
  handle("app:ping", () => ({ ok: true, data: "pong", error: "" }));
  handle("app:version", () => ({ version: app.getVersion(), development: !app.isPackaged }));
  handle("updates:check", () => checkForUpdates());
  handle("captions:tracks", (_event, payload) => captions.tracks(payload?.id));
  handle("captions:fetch", (_event, payload) =>
    captions.fetch(payload?.id, payload?.language, payload?.generated),
  );
  // YouTube's settings sheet is inside a cross-origin iframe. Main can inspect
  // that frame directly; the renderer cannot.
  handle("youtube:embedSettings", async (event) => {
    const frames = event.sender.mainFrame?.framesInSubtree ?? [];
    const frame = frames.find((candidate) =>
      candidate.url.startsWith("https://www.youtube.com/embed/"),
    );
    if (!frame || frame.isDestroyed()) return false;
    try {
      const open = await frame.executeJavaScript(
        "Boolean(document.querySelector('.ytSpecBottomSheetLayoutHost.ytSpecBottomSheetLayoutContainer.ytSpecBottomSheetLayoutModern'))",
      );
      return open === true;
    } catch {
      return false;
    }
  });
  handle("dialog:openDocument", async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Import a text or PDF file",
      properties: ["openFile"],
      filters: [
        { name: "Text and PDF files", extensions: ["txt", "pdf"] },
        { name: "Text files", extensions: ["txt"] },
        { name: "PDF files", extensions: ["pdf"] },
        { name: "All files", extensions: ["*"] },
      ],
    });
    if (result.canceled) return null;
    const path = result.filePaths[0];
    const extension = path.split(".").pop()?.toLowerCase();
    if (extension !== "txt" && extension !== "pdf") {
      throw new Error("Choose a .txt or .pdf file.");
    }
    return path;
  });
  handle("dialog:openImage", async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Choose a thumbnail image",
      properties: ["openFile"],
      filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (result.canceled) return null;
    const path = result.filePaths[0];
    const extension = path.split(".").pop()?.toLowerCase();
    if (!["jpg", "jpeg", "png", "webp"].includes(extension)) {
      throw new Error("Choose a JPG, PNG or WebP image.");
    }
    return path;
  });
  handle("dialog:openTranscript", async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Choose a text transcript",
      properties: ["openFile"],
      filters: [{ name: "Text transcript", extensions: ["txt"] }],
    });
    return result.canceled ? null : result.filePaths[0];
  });
  handle("dialog:openVocabulary", async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Import vocabulary backup",
      properties: ["openFile"],
      filters: [{ name: "JSON backup", extensions: ["json"] }],
    });
    if (result.canceled) return null;
    const path = result.filePaths[0];
    if (!path.toLowerCase().endsWith(".json")) {
      throw new Error("Choose a .json vocabulary backup.");
    }
    return path;
  });
  handle("dialog:openVideo", async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Import a video",
      properties: ["openFile"],
      filters: [
        { name: "Video files", extensions: videoExtensions },
        { name: "All files", extensions: ["*"] },
      ],
    });
    return result.canceled ? null : result.filePaths[0];
  });
  handle("vocabulary:export", async (event, payload = {}) => {
    const format = payload?.format;
    if (format !== "json" && format !== "csv") {
      throw new Error("Unsupported vocabulary export format.");
    }
    const content = payload?.content;
    if (typeof content !== "string" || content.length === 0) {
      throw new Error("There are no saved words to export.");
    }
    if (content.length > 64 * 1024 * 1024) {
      throw new Error("The vocabulary export is too large to save.");
    }
    const date = new Date().toISOString().slice(0, 10);
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: "Export vocabulary",
      defaultPath: join(app.getPath("documents"), `vocabulary-${date}.${format}`),
      filters: [{ name: format === "json" ? "JSON" : "CSV", extensions: [format] }],
    });
    if (result.canceled || !result.filePath) return null;
    const filePath = result.filePath.toLowerCase().endsWith(`.${format}`)
      ? result.filePath
      : `${result.filePath}.${format}`;
    await writeFile(filePath, content, "utf8");
    return filePath;
  });
  const mediaOwners = new WeakMap();
  handle("video:expose", async (event, path) => {
    const sender = event.sender;
    let state = mediaOwners.get(sender);
    if (!state) {
      state = { generation: 0 };
      mediaOwners.set(sender, state);
      const revoke = () => {
        state.generation++;
        releaseVideos(sender.id);
      };
      sender.once("destroyed", revoke);
      sender.on("render-process-gone", revoke);
    }
    const generation = state.generation;
    const record = await exposeVideo(path, sender.id);
    if (sender.isDestroyed() || state.generation !== generation) {
      releaseVideo(record.id, sender.id);
      throw new Error("Video window is no longer available.");
    }
    return { id: record.id, url: record.url, name: basename(record.local) };
  });
  handle("video:release", (event, id) => {
    releaseVideo(id, event.sender.id);
    return null;
  });
  handle("video:probe", async (_event, id) => {
    const selected = currentMedia(id);
    try {
      const { stdout } = await run(
        toolPath("ffprobe"),
        [
          "-v",
          "error",
          "-protocol_whitelist",
          "file",
          "-format_whitelist",
          "mov,matroska,webm,avi,mpegts",
          "-show_entries",
          "format=format_name:stream=index,codec_type,codec_name:stream_tags=language,title",
          "-of",
          "json",
          "-i",
          selected.local,
        ],
        { maxBuffer: 1024 * 1024, timeout: 30000, windowsHide: true },
      );
      const { format, streams = [] } = JSON.parse(stdout);
      return {
        container: format?.format_name ?? "",
        video: streams.find((stream) => stream.codec_type === "video")?.codec_name ?? "",
        audio: streams
          .filter((stream) => stream.codec_type === "audio")
          .map((stream) => stream.codec_name),
        tracks: streams
          .filter((stream) => stream.codec_type === "subtitle" && textCodecs.has(stream.codec_name))
          .map((stream) => ({
            index: stream.index,
            language: stream.tags?.language ?? "",
            label: [stream.tags?.title, stream.tags?.language, stream.codec_name]
              .filter(Boolean)
              .join(" · "),
          })),
      };
    } catch (error) {
      throw ffprobeError(error);
    }
  });
  handle("video:track", async (_event, id, index) => {
    const selected = currentMedia(id);
    let probe;
    try {
      const { stdout } = await run(
        toolPath("ffprobe"),
        [
          "-v",
          "error",
          "-protocol_whitelist",
          "file",
          "-show_entries",
          "stream=index,codec_type,codec_name",
          "-of",
          "json",
          "-i",
          selected.local,
        ],
        { maxBuffer: 1024 * 1024, timeout: 30000, windowsHide: true },
      );
      probe = JSON.parse(stdout);
    } catch (error) {
      throw ffprobeError(error);
    }
    const track = (probe.streams ?? []).find(
      (stream) => stream.index === index && stream.codec_type === "subtitle",
    );
    if (!track) throw new Error("Choose a text subtitle track.");
    try {
      const { stdout } = await run(
        toolPath("ffmpeg"),
        [
          "-v",
          "error",
          "-nostdin",
          "-protocol_whitelist",
          "file",
          "-format_whitelist",
          "mov,matroska,webm,avi,mpegts",
          "-i",
          selected.local,
          "-map",
          `0:${index}`,
          "-c:s",
          "webvtt",
          "-f",
          "webvtt",
          "pipe:1",
        ],
        { maxBuffer: subtitleLimit, timeout: 45000, windowsHide: true },
      );
      return stdout;
    } catch (error) {
      throw new Error(
        error.code === "ENOENT"
          ? "Install FFmpeg to extract embedded subtitles."
          : "FFmpeg could not extract this text track.",
        { cause: error },
      );
    }
  });
  handle("video:attach", async (event, id) => {
    currentMedia(id);
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      properties: ["openFile"],
      filters: [{ name: "Text subtitles", extensions: ["srt", "vtt"] }],
    });
    if (result.canceled) return null;
    currentMedia(id);
    const path = result.filePaths[0];
    const info = await stat(path);
    if (!info.isFile() || info.size > subtitleLimit) {
      throw new Error("Choose a subtitle file under 8 MiB.");
    }
    return {
      path,
      name: basename(path),
      text: new TextDecoder("utf-8", { fatal: true }).decode(await readFile(path)),
    };
  });
  handle("shell:openExternal", async (_event, url) => {
    if (typeof url !== "string" || !url.startsWith("https://")) {
      throw new Error("Only HTTPS links can be opened in the browser.");
    }
    await shell.openExternal(url);
    return null;
  });
  handle("dev:emit", (event, payload) => {
    event.sender.send("core:event", {
      name: payload?.name ?? "dev",
      payload: payload ?? null,
      at: Date.now(),
    });
    return { ok: true, data: null, error: "" };
  });
  handle("core:invoke", async (event, command, payload) => {
    if (!native) return { ok: false, data: null, error: "Native core is unavailable." };
    try {
      const reply = JSON.parse(await native.invoke(command, JSON.stringify(payload ?? {})));
      if (reply.ok && /^(dictionary:saveOrder)$/.test(command)) {
        setTimeout(() => {
          try {
            event.sender.send("core:event", { name: "settings-changed" });
          } catch {
            // The invoking window may have closed while the command completed.
          }
        }, 200);
      }
      if (
        reply.ok &&
        /^(document:(add|import|update|rename|setThumbnail|removeThumbnail|remove)|video:(import|rename|setThumbnail|removeThumbnail|remove|saveProgress|saveSubtitles)|vocabulary:(save|edit|remove|create|import)|review:(grade|undo|createDeck|updateDeck|deleteDeck|saveSettings)|progress:saveDocument)$/.test(
          command,
        )
      ) {
        // Give a freshly mounted renderer time to subscribe before notifying.
        setTimeout(() => {
          try {
            event.sender.send("core:event", { name: "library-changed" });
          } catch {
            // The window may have closed before the notification fired.
          }
        }, 200);
      }
      return reply;
    } catch (error) {
      return {
        ok: false,
        data: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  });
};
