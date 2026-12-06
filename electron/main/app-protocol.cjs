const { net } = require("electron");
const { extname, join, normalize, sep } = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_SCHEME = "sori-app";
const APP_HOST = "app";
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

// Serve the packaged renderer from a privileged scheme so the page has a real
// origin. A file:// page cannot receive a CSP through response headers.
async function serveApp(request, root, csp) {
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (url.hostname !== APP_HOST) return new Response(null, { status: 404 });

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response(null, { status: 400 });
  }

  const base = normalize(root);
  const target = normalize(join(base, pathname));
  if (target === base || !target.startsWith(`${base}${sep}`)) {
    return new Response(null, { status: 404 });
  }

  try {
    const response = await net.fetch(pathToFileURL(target).toString());
    if (!response.ok) return response;
    const headers = new Headers(response.headers);
    const contentType = contentTypes[extname(target).toLowerCase()];
    if (contentType) headers.set("Content-Type", contentType);
    if (contentType?.startsWith("text/html")) {
      headers.set("Content-Security-Policy", csp);
    }
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status,
      headers,
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

module.exports = { APP_ORIGIN, APP_SCHEME, serveApp };
