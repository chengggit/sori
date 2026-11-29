const { webFrameMain } = require("electron");

const css = `
  * { scrollbar-width: auto !important; scrollbar-color: auto !important; }
  ::-webkit-scrollbar { width: 4px !important; height: 4px !important; }
  ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent !important; }
  ::-webkit-scrollbar-thumb { background: rgba(110,110,110,.45) !important; border: 0 !important; border-radius: 999px !important; }
  ::-webkit-scrollbar-thumb:hover { background: rgba(110,110,110,.7) !important; }
  ::-webkit-scrollbar-button { display: none !important; }
`;
const script = `(() => {
  if (window.__soriScrollbarSheet) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(${JSON.stringify(css)});
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  window.__soriScrollbarSheet = sheet;
})()`;

function attach(contents) {
  contents.on("did-frame-finish-load", (_event, main, processId, routingId) => {
    if (main) return;
    const frame = webFrameMain.fromId(processId, routingId);
    if (!frame || frame.parent !== contents.mainFrame) return;
    try {
      const url = new URL(frame.url);
      if (url.protocol !== "https:" || /(^|\.)(youtube\.com|youtube-nocookie\.com)$/.test(url.hostname))
        return;
      void frame.executeJavaScript(script).catch(() => {});
    } catch {
      /* Detached or navigated frame. */
    }
  });
}
module.exports = { attach, css };
