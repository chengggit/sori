const { app } = require("electron");
const { randomUUID } = require("node:crypto");
const { createReadStream } = require("node:fs");
const { realpath, stat, readFile } = require("node:fs/promises");
const { extname, join } = require("node:path");
const { Readable } = require("node:stream");

const videoExtensions = ["mkv", "mp4", "m4v", "mov", "webm", "avi", "ts"];
const videoMime = {
  mkv: "video/x-matroska",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  avi: "video/x-msvideo",
  ts: "video/mp2t",
};
const textCodecs = new Set(["subrip", "ass", "ssa", "mov_text", "webvtt", "text"]);
const subtitleLimit = 8 * 1024 * 1024;
const mediaFiles = new Map();
let appOrigins = new Set();

function setAppOrigins(origins) {
  appOrigins = new Set(origins.filter(Boolean));
}

function requestOrigin(request) {
  return request.headers?.get?.("origin") ?? "";
}

function isAppOrigin(origin) {
  return Boolean(origin) && appOrigins.has(origin);
}

// Only the app renderer may read managed files. Embedded dictionary frames have
// their own HTTPS origin and must not receive a CORS grant.
function allowAppOrigin(request, headers) {
  const origin = requestOrigin(request);
  if (isAppOrigin(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function rejectForeignOrigin(request) {
  const origin = requestOrigin(request);
  return origin && !isAppOrigin(origin);
}

const thumbnailMime = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

async function serveThumbnail(request) {
  const match = /^sori-thumbnail:\/\/(video|document)\/([^\s]+)$/.exec(request.url);
  if (!match) return new Response(null, { status: 404 });
  const [, kind, name] = match;
  // Auto-generated video frames keep their plain numeric JPEG name; custom
  // covers are copied under a prefixed name so they can be removed without
  // deleting the generated frame.
  let filename = null;
  if (kind === "video" && /^[1-9]\d*\.jpg$/.test(name)) {
    filename = name;
  } else {
    const custom = /^custom-(video|document)-([1-9]\d*)\.(jpg|png|webp)$/.exec(name);
    if (custom && custom[1] === kind) filename = name;
  }
  if (!filename) return new Response(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
  if (rejectForeignOrigin(request)) return new Response(null, { status: 403 });
  try {
    const path = join(app.getPath("userData"), "thumbnails", filename);
    const info = await stat(path);
    if (!info.isFile() || info.size > 8 * 1024 * 1024) return new Response(null, { status: 404 });
    const headers = allowAppOrigin(request, {
      "Content-Type": thumbnailMime[filename.split(".").pop()] ?? "image/jpeg",
    });
    return new Response(request.method === "HEAD" ? null : await readFile(path), { headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

async function servePdf(request) {
  const match = /^sori-pdf:\/\/pdf\/(\d+)\.pdf$/.exec(request.url);
  if (!match) return new Response(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
  if (rejectForeignOrigin(request)) return new Response(null, { status: 403 });

  const path = join(app.getPath("userData"), "pdfs", `${match[1]}.pdf`);
  let info;
  try {
    info = await stat(path);
  } catch {
    return new Response(null, { status: 404 });
  }
  if (!info.isFile()) return new Response(null, { status: 404 });

  let start = 0;
  let end = info.size - 1;
  const headers = allowAppOrigin(request, {
    "Content-Type": "application/pdf",
    "Accept-Ranges": "bytes",
  });
  const range = request.headers.get("range");
  const unsatisfiable = () =>
    new Response(null, {
      status: 416,
      headers: { ...headers, "Content-Range": `bytes */${info.size}` },
    });
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!parts || (!parts[1] && !parts[2])) return unsatisfiable();
    if (parts[1]) {
      start = Number(parts[1]);
      if (parts[2]) end = Math.min(end, Number(parts[2]));
    } else {
      start = Math.max(0, info.size - Number(parts[2]));
    }
    if (!Number.isSafeInteger(start) || start > end) return unsatisfiable();
    headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const body =
    request.method === "HEAD" ? null : Readable.toWeb(createReadStream(path, { start, end }));
  return new Response(body, { status: range ? 206 : 200, headers });
}

function serveMedia(request) {
  const match = /^sori-media:\/\/watch\/([^/]+)\/video(?:\.(\w+))?$/.exec(request.url);
  const selected = match ? mediaFiles.get(match[1]) : undefined;
  if (!selected || request.url !== selected.url) return new Response(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });

  let start = 0;
  let end = selected.size - 1;
  const headers = { "Accept-Ranges": "bytes", "Content-Type": selected.type };
  const range = request.headers.get("range");
  const unsatisfiable = () =>
    new Response(null, {
      status: 416,
      headers: { ...headers, "Content-Range": `bytes */${selected.size}` },
    });
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!parts || (!parts[1] && !parts[2])) return unsatisfiable();
    if (parts[1]) {
      start = Number(parts[1]);
      if (parts[2]) end = Math.min(end, Number(parts[2]));
    } else {
      start = Math.max(0, selected.size - Number(parts[2]));
    }
    if (!Number.isSafeInteger(start) || start > end) return unsatisfiable();
    headers["Content-Range"] = `bytes ${start}-${end}/${selected.size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const body =
    request.method === "HEAD" ? null : Readable.toWeb(createReadStream(selected.local, { start, end }));
  return new Response(body, { status: range ? 206 : 200, headers });
}

async function exposeVideo(path, owner) {
  const local = await realpath(path);
  const info = await stat(local);
  if (!info.isFile() || !info.size) throw new Error("Choose a non-empty local video file.");
  const extension = extname(path).slice(1).toLowerCase();
  if (!videoExtensions.includes(extension)) throw new Error("Choose a supported video file.");
  const id = randomUUID();
  const url = `sori-media://watch/${id}/video${extension ? `.${extension}` : ""}`;
  const record = {
    id,
    owner,
    local,
    size: info.size,
    url,
    type: videoMime[extension] || "application/octet-stream",
  };
  mediaFiles.set(id, record);
  return record;
}

// Revocation only removes the capability. Streams already opened keep their own
// file handle/path and can finish without depending on the registry entry.
function releaseVideo(id, owner) {
  if (mediaFiles.get(id)?.owner === owner) mediaFiles.delete(id);
}

function releaseVideos(owner) {
  for (const [id, record] of mediaFiles) if (record.owner === owner) mediaFiles.delete(id);
}

function currentMedia(id) {
  const record = mediaFiles.get(id);
  if (!record) throw new Error("The open video is no longer available.");
  return record;
}

module.exports = {
  setAppOrigins,
  serveThumbnail,
  servePdf,
  serveMedia,
  exposeVideo,
  releaseVideo,
  releaseVideos,
  currentMedia,
  videoExtensions,
  textCodecs,
  subtitleLimit,
};
