import { extractArticle } from "./extract.ts";
import { locateQuotes } from "./highlight.ts";
import { ext } from "./ext.ts";
import { PANEL_CSS, renderPanel, withLookup, type PanelState } from "./ui.ts";
import { chipTerm, isQuestion, sentenceAround } from "./explain.ts";
import { mdToHtml } from "./markdown.ts";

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
  let thoughtsTimer: ReturnType<typeof setTimeout> | undefined;
  const flushThoughts = async () => {
    clearTimeout(thoughtsTimer);
    if (state.status === "ready") await ext.runtime.sendMessage({ type: "set-thoughts", text: state.thoughts ?? "" });
  };
  const draw = () => renderPanel(root, state, actions);
  const actions = {
    async summarise(force: boolean) {
      state = { status: "loading" }; draw();
      const r = await ext.runtime.sendMessage({ type: "summarise-tab", force });
      state = r.error ? { status: "error", error: r.error } : { status: "ready", ...r, saved: r.saved ? "yes" : "no" };
      draw();
    },
    async save() {
      await flushThoughts();
      state = { ...state, saved: "saving", saveError: undefined }; draw();
      const r = await ext.runtime.sendMessage({ type: "save" });
      state = r.error ? { ...state, saved: "no", saveError: r.error } : { ...state, saved: "yes", thoughtsDirty: false };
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
    setThoughts(text: string) {
      state = { ...state, thoughts: text, thoughtsDirty: state.saved === "yes" || state.thoughtsDirty };
      clearTimeout(thoughtsTimer);
      thoughtsTimer = setTimeout(flushThoughts, 500);
    },
    async explain(term: string) {
      state = { ...state, glossary: withLookup(state), explain: { term, status: "loading", question: isQuestion(term) } }; draw();
      const r = await ext.runtime.sendMessage({ type: "explain", term, sentence: "" });
      state = r?.error
        ? { ...state, explain: { term, status: "error", error: r.error } }
        : { ...state, explain: { term: r.term ?? term, status: "ready", explanation_md: r.explanation_md, question: !!r.question } };
      draw();
    },
    close() { closeOverlay(); },
  };
  actions.summarise(false);
}

// ---- Explain a word: select 1–8 words and an "Explain" chip appears beside them ----
// One shadow host for the chip and its popover; it is removed whenever they close.
let exHost: HTMLElement | null = null;
let exRange: Range | null = null;
let exTimer: ReturnType<typeof setTimeout> | undefined;
let chipOnly = false;
// Re-injection replaces the old copy's listeners, like the message listener above.
if (w.__colliderExplainOff) { try { w.__colliderExplainOff(); } catch { /* old copy */ } }

function closeExplain() {
  exHost?.remove();
  exHost = null; exRange = null;
}

const EX_CSS = `
.collider { padding: 0; background: transparent; }
.chip { font: 600 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; border: 0; border-radius: 999px; padding: 6px 10px;
  background: #1d1d1f; color: #fff; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.2); animation: rise .18s var(--ease) both; }
.chip:hover { background: #3a3a3c; } .chip:focus-visible { outline: 2px solid #0a58ca; outline-offset: 2px; }
.pop { width: min(320px, calc(100vw - 16px)); padding: 10px 12px; border-radius: 10px; background: #fff; color: #1d1d1f;
  box-shadow: 0 6px 24px rgba(0,0,0,.22); font-size: 14px; animation: rise .2s var(--ease) both; }
.pop p { margin: 0 0 6px; } .pop p:last-child { margin: 0; } .pop .t { font-weight: 600; }
@media (prefers-color-scheme: dark) { .pop { background: #2c2c2e; color: #f2f2f7; } .chip { background: #f2f2f7; color: #1c1c1e; } }`;

function exMount(): ShadowRoot {
  closeExplain();
  exHost = document.createElement("div");
  exHost.style.cssText = "position:fixed;z-index:2147483647;left:0;top:0;";
  const shadow = exHost.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = PANEL_CSS + EX_CSS;
  shadow.append(style);
  document.documentElement.appendChild(exHost);
  return shadow;
}

/** Place the host just below the selection, kept inside the window. */
function exPlace(width: number) {
  if (!exHost || !exRange) return;
  const r = exRange.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.left, innerWidth - width - 8));
  const below = r.bottom + 6;
  exHost.style.left = left + "px";
  exHost.style.top = (below + 40 > innerHeight ? Math.max(8, r.top - 40) : below) + "px";
}

function showChip(term: string, range: Range) {
  const shadow = exMount();
  exRange = range.cloneRange();
  chipOnly = true;
  const wrap = document.createElement("div");
  wrap.className = "collider";
  const chip = document.createElement("button");
  chip.className = "chip";
  chip.textContent = "Explain";
  chip.title = `Explain “${term}”`;
  wrap.append(chip);
  shadow.append(wrap);
  exPlace(80);
  chip.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection
  chip.addEventListener("click", () => openExplain(term));
}

async function openExplain(term: string) {
  const range = exRange;
  if (!range) return;
  const text = (range.startContainer.parentElement?.closest("p,li,blockquote,td,h1,h2,h3,h4,figcaption,div") ?? range.startContainer.parentElement)?.textContent ?? "";
  let sentence = "";
  const at = text.indexOf(range.toString());
  if (at >= 0) sentence = sentenceAround(text, at, range.toString().length);
  const shadow = exMount();
  exRange = range;
  chipOnly = false;
  const wrap = document.createElement("div");
  wrap.className = "collider";
  const pop = document.createElement("div");
  pop.className = "pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", `Explanation of ${term}`);
  const head = document.createElement("p");
  head.className = "t";
  head.textContent = term;
  const body = document.createElement("div");
  body.className = "msg";
  body.textContent = "Looking it up…";
  pop.append(head, body);
  wrap.append(pop);
  shadow.append(wrap);
  exPlace(320);
  const myHost = exHost;
  const r = await ext.runtime.sendMessage({ type: "explain", term, sentence }).catch((e: Error) => ({ error: e.message }));
  if (exHost !== myHost) return; // closed meanwhile
  if (r?.error) { body.className = "err"; body.textContent = r.error; }
  else { body.className = ""; body.innerHTML = mdToHtml(r?.explanation_md ?? ""); } // mdToHtml escapes everything first
  exPlace(320);
}

function onSelect(e: Event) {
  if (exHost && e.composedPath().includes(exHost)) return; // a click on the chip or popover itself
  if ((e as KeyboardEvent).key === "Escape") return; // Esc just closed it; don't bring the chip back
  clearTimeout(exTimer);
  exTimer = setTimeout(async () => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { closeExplainIfChip(); return; }
    const range = sel.getRangeAt(0);
    const anchor = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    if (anchor && host?.contains(anchor)) return;
    const term = chipTerm(sel.toString(), anchor);
    if (!term) { closeExplainIfChip(); return; }
    // Laptop: no chip while the desktop switch is off.
    const s = await ext.runtime.sendMessage({ type: "switch-state" }).catch(() => null);
    if (!s?.on) return;
    showChip(term, range);
  }, 250);
}

function closeExplainIfChip() { if (exHost && chipOnly) closeExplain(); }

const onDown = (e: Event) => { if (exHost && !e.composedPath().includes(exHost)) closeExplain(); };
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeExplain(); };
const onScroll = () => {
  if (!exHost || !exRange) return;
  const r = exRange.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) closeExplain(); else exPlace(exHost.offsetWidth || 80);
};
document.addEventListener("mouseup", onSelect);
document.addEventListener("keyup", onSelect);
document.addEventListener("mousedown", onDown, true);
document.addEventListener("keydown", onKey, true);
addEventListener("scroll", onScroll, { passive: true, capture: true });
w.__colliderExplainOff = () => {
  closeExplain();
  document.removeEventListener("mouseup", onSelect);
  document.removeEventListener("keyup", onSelect);
  document.removeEventListener("mousedown", onDown, true);
  document.removeEventListener("keydown", onKey, true);
  removeEventListener("scroll", onScroll, { capture: true } as any);
};
