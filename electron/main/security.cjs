const { ipcMain, session } = require("electron");

// Custom dictionary templates need HTTPS frames; scripts, connections and
// all other resource types keep their explicit application allowlists.
const cspBase =
  "default-src 'self'; script-src 'self' https://www.youtube.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: sori-thumbnail: https://i.ytimg.com https://yt3.ggpht.com https://yt3.googleusercontent.com; font-src 'self' data:; media-src 'self' sori-media:; frame-src https:";
const productionCsp = `${cspBase}; connect-src sori-pdf: sori-media:`;
function applyCsp(isDev, devOrigin) {
  const devHost = isDev ? devOrigin.replace(/^https?:\/\//, "").split("/")[0] : "";
  const csp = isDev
    ? `${cspBase}; connect-src 'self' sori-pdf: sori-media: ws://${devHost}`
    : productionCsp;

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    // Never overwrite a third-party dictionary's own script/frame policy.
    if (details.resourceType !== "mainFrame") {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [csp],
      },
    });
  });
}

// The packaged renderer uses a custom scheme, which gives YouTube embeds no
// usable Referer. YouTube rejects those embeds with error 153. Supply a valid
// HTTPS referrer for YouTube requests only; other traffic is untouched.
function applyYouTubeReferrer() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        "https://youtube.com/*",
        "https://www.youtube.com/*",
        "https://*.youtube.com/*",
        "https://*.youtube-nocookie.com/*",
        "https://*.ytimg.com/*",
        "https://*.ggpht.com/*",
        "https://*.googlevideo.com/*",
      ],
    },
    (details, callback) => {
      callback({
        requestHeaders: {
          ...details.requestHeaders,
          Referer: "https://github.com/chengggit/sori/",
        },
      });
    },
  );
}

function isOwnFrame(frame, pageUrl) {
  if (!frame || frame.parent) return false;
  const url = frame.url.split("#")[0];
  return url === pageUrl || url.startsWith(`${pageUrl}?`);
}

function handle(pageUrl, channel, listener) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isOwnFrame(event.senderFrame, pageUrl)) throw new Error("Unauthorized IPC caller.");
    return listener(event, ...args);
  });
}

module.exports = { applyCsp, applyYouTubeReferrer, handle, productionCsp };
