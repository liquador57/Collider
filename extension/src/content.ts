import { extractArticle } from "./extract.ts";
import { ext } from "./ext.ts";
import { PANEL_CSS, renderPanel, type PanelState } from "./ui.ts";

// Injected on demand by the background (see inject.ts), possibly more than once per page.
// The newest copy always takes over: it removes the previous copy's listener (so a page never
// answers twice) and registers its own. A copy left behind by an extension reload can't answer,
// so a "loaded already" flag alone would leave the page silent.
const w = window as any;
try { if (w.__colliderListener) ext.runtime.onMessage.removeListener(w.__colliderListener); } catch { /* old, dead copy */ }
w.__colliderListener = onMessage;
ext.runtime.onMessage.addListener(onMessage);

// Answer the background's request for the article on this page.
function onMessage(msg: any, _sender: unknown, sendResponse: (r: unknown) => void): boolean {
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
}

// Tablet (Firefox for Android): an overlay on the page, so the owner never leaves the article.
let host: HTMLElement | null = null;

const calm = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
const SHEET = { duration: 280, easing: "cubic-bezier(.2,.7,.2,1)" };

function closeOverlay() {
  const el = host;
  host = null;
  if (!el) return;
  if (!calm() || !el.animate) { el.remove(); return; }
  el.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(100%)", opacity: 0.6 }], { ...SHEET, duration: 220, fill: "forwards" })
    .finished.then(() => el.remove(), () => el.remove());
}

function showOverlay() {
  if (host) { host.remove(); host = null; } // re-opening swaps instantly, no double animation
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
  // The sheet rises from the bottom edge, like a native share sheet.
  if (calm() && host.animate) host.animate([{ transform: "translateY(100%)" }, { transform: "none" }], SHEET);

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
    close() { closeOverlay(); },
  };
  actions.summarise(false);
}
