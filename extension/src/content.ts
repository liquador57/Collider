import { extractArticle } from "./extract.ts";
import { ext, TARGET } from "./ext.ts";
import { PANEL_CSS, renderPanel, type PanelState } from "./ui.ts";

// Answer the background's request for the article on this page.
ext.runtime.onMessage.addListener((msg: any, _sender: unknown, sendResponse: (r: unknown) => void) => {
  if (msg?.type === "extract") {
    try {
      sendResponse({ article: extractArticle(document, location.href) });
    } catch (e) {
      sendResponse({ article: null, error: (e as Error).message });
    }
    return true;
  }
  if (msg?.type === "show-overlay") {
    showOverlay();
    sendResponse({ ok: true });
    return true;
  }
  return false;
});

// Laptop: tell the background a page has loaded. It decides (desktop switch on + auto-summary
// ticked) whether to summarise. The content script never reads settings or tokens.
if (TARGET === "chrome" && window.top === window) {
  setTimeout(() => ext.runtime.sendMessage({ type: "page-loaded" }).catch(() => {}), 1500);
}

// Tablet (Firefox for Android): an overlay on the page, so the owner never leaves the article.
let host: HTMLElement | null = null;

function showOverlay() {
  if (host) { host.remove(); host = null; }
  host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:0;right:0;bottom:0;max-height:75vh;z-index:2147483647;overflow:auto;" +
    "border-radius:16px 16px 0 0;box-shadow:0 -6px 24px rgba(0,0,0,.25);";
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = PANEL_CSS;
  const root = document.createElement("div");
  shadow.append(style, root);
  document.documentElement.appendChild(host);

  let state: PanelState = { status: "loading" };
  const draw = () => renderPanel(root, state, actions);
  const actions = {
    async summarise(force: boolean) {
      state = { status: "loading" }; draw();
      const r = await ext.runtime.sendMessage({ type: "summarise-tab", force });
      state = r.error ? { status: "error", error: r.error } : { status: "ready", ...r, saved: r.saved ? "yes" : "no" };
      draw();
    },
    async save() {
      state = { ...state, saved: "saving", saveError: undefined }; draw();
      const r = await ext.runtime.sendMessage({ type: "save" });
      state = r.error ? { ...state, saved: "no", saveError: r.error } : { ...state, saved: "yes" };
      draw();
    },
    openSettings() { ext.runtime.sendMessage({ type: "open-options" }); },
    close() { host?.remove(); host = null; },
  };
  actions.summarise(false);
}
