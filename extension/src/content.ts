import { extractArticle } from "./extract.ts";
import { locateQuotes } from "./highlight.ts";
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
  if (msg?.type === "highlight") {
    highlight(msg.quotes ?? []);
    sendResponse({ found: ranges.length, foundIdx: byQuote.flatMap((r, i) => (r ? [i] : [])) });
    return true;
  }
  if (msg?.type === "clear-highlights") {
    clearHighlights();
    sendResponse({ ok: true });
    return true;
  }
  if (msg?.type === "focus-highlight") {
    sendResponse({ ok: focusQuote(msg.quote, msg.scroll !== false) });
    return true;
  }
  if (msg?.type === "next-highlight") {
    sendResponse({ index: nextHighlight() });
    return true;
  }
  if (msg?.type === "show-overlay") {
    showOverlay();
    sendResponse({ ok: true });
    return true;
  }
  return false;
}

// ---- Key-passage highlights ----
// Uses the CSS Custom Highlight API: the page's own HTML is never changed, so nothing on the
// site can break, and clearing is instant.
const HL = "collider", HL_FOCUS = "collider-focus";
let ranges: Range[] = [];
let byQuote: (Range | null)[] = [];
let cursor = -1;
let focusTimer: ReturnType<typeof setTimeout> | undefined;

function ensureHighlightStyle() {
  if (document.getElementById("collider-hl-style")) return;
  const s = document.createElement("style");
  s.id = "collider-hl-style";
  s.textContent =
    `::highlight(${HL}) { background-color: rgba(255, 196, 0, .32); color: inherit; }` +
    `::highlight(${HL_FOCUS}) { background-color: rgba(255, 170, 0, .62); color: inherit; }` +
    `@media (prefers-color-scheme: dark) { ::highlight(${HL}) { background-color: rgba(255, 200, 40, .28); } }`;
  (document.head ?? document.documentElement).appendChild(s);
}

function textNodes(): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      if (!p || !n.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
      if (p.closest("script,style,noscript,template,nav,header,footer,aside,[aria-hidden=true]")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

function highlight(quotes: string[]): number {
  const reg = (globalThis as any).CSS?.highlights;
  const HighlightCtor = (globalThis as any).Highlight;
  if (!reg || !HighlightCtor || !document.body) return 0;
  clearHighlights();
  const nodes = textNodes();
  byQuote = quotes.map(() => null);
  for (const h of locateQuotes(nodes.map((n) => n.nodeValue ?? ""), quotes)) {
    const r = document.createRange();
    r.setStart(nodes[h.start.node], h.start.offset);
    r.setEnd(nodes[h.end.node], h.end.offset);
    byQuote[h.quote] = r;
  }
  ranges = byQuote.filter((r): r is Range => !!r).sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b));
  if (!ranges.length) return 0;
  ensureHighlightStyle();
  reg.set(HL, new HighlightCtor(...ranges));
  return ranges.length;
}

function clearHighlights() {
  const reg = (globalThis as any).CSS?.highlights;
  reg?.delete(HL); reg?.delete(HL_FOCUS);
  ranges = []; byQuote = []; cursor = -1;
}

/** Show one passage: scroll it to the middle of the screen and briefly deepen its highlight. */
function focusRange(r: Range, scroll: boolean) {
  if (scroll) r.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: calm() ? "smooth" : "auto" });
  const reg = (globalThis as any).CSS?.highlights;
  const HighlightCtor = (globalThis as any).Highlight;
  if (!reg || !HighlightCtor) return;
  reg.set(HL_FOCUS, new HighlightCtor(r));
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => reg.delete(HL_FOCUS), 1600);
}

function focusQuote(quote: number, scroll: boolean): boolean {
  const r = byQuote[quote];
  if (!r) return false;
  cursor = ranges.indexOf(r);
  focusRange(r, scroll);
  return true;
}

/** Scroll to the next highlighted passage and briefly emphasise it. */
function nextHighlight(): number {
  if (!ranges.length) return -1;
  cursor = (cursor + 1) % ranges.length;
  focusRange(ranges[cursor], true);
  return cursor;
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
    async toggleHighlights() {
      const on = state.highlightsOn === false;
      const r = await ext.runtime.sendMessage({ type: "set-highlights", on });
      state = { ...state, highlightsOn: on, highlighted: r?.found ?? 0, foundIdx: r?.foundIdx ?? [] }; draw();
    },
    nextHighlight() { nextHighlight(); },
    focusPoint(i: number, scroll: boolean) { focusQuote(i, scroll); },
    close() { closeOverlay(); },
  };
  actions.summarise(false);
}
