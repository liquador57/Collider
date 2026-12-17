import { mdToHtml } from "./markdown.ts";
import type { Article, SummaryResult } from "../../supabase/functions/_shared/types.ts";

export interface PanelState {
  status: "idle" | "loading" | "ready" | "error";
  /** What the local model is doing right now, while it summarises. */
  progress?: string;
  article?: Article;
  result?: SummaryResult;
  error?: string;
  saved?: "no" | "saving" | "yes";
  saveError?: string;
  /** How many key passages were found and highlighted on the page. */
  highlighted?: number;
  highlightsOn?: boolean;
  /** Which key passages (by index) were found on the page. */
  foundIdx?: number[];
  /** The word lookup currently shown under the input. */
  explain?: { term: string; status: "loading" | "ready" | "error"; explanation_md?: string; error?: string; question?: boolean };
  /** Earlier lookups for this article, newest first. */
  glossary?: { term: string; explanation_md: string; question?: boolean }[];
  /** The reader's own notes on the article, saved into the Obsidian note. */
  thoughts?: string;
  /** Thoughts changed since the note was saved. */
  thoughtsDirty?: boolean;
  /** Just summaries mode: nothing can be saved, so there's no Save button or My thoughts box. */
  noSave?: boolean;
}

export interface PanelActions {
  summarise(force: boolean): void;
  save(): void;
  openSettings(): void;
  toggleHighlights?(): void;
  nextHighlight?(): void;
  /** Point at one key passage in the article; scroll = jump the page to it. */
  focusPoint?(quote: number, scroll: boolean): void;
  close?(): void;
  /** Look up a typed word or phrase. */
  explain?(term: string): void;
  /** The reader typed in the My thoughts box. */
  setThoughts?(text: string): void;
}

export const PANEL_CSS = `
:host, .collider { all: initial; }
.collider { font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1d1d1f; background: #fff;
  display: block; box-sizing: border-box; padding: 14px 16px 18px; }
.collider * { box-sizing: border-box; }
.top { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.brand { font-weight: 700; letter-spacing: .02em; flex: 1; }
.icon { border: 0; background: transparent; font-size: 18px; cursor: pointer; color: #555; padding: 4px 6px; }
h3 { font-size: 16px; margin: 0 0 2px; line-height: 1.3; }
.meta { color: #666; font-size: 12px; margin-bottom: 10px; }
.via { display: inline-block; font-size: 11px; color: #555; background: #f1f1f3; border-radius: 10px; padding: 1px 8px; margin-top: 8px; }
.via.fell { background: #fff4d6; color: #7a5800; }
.body p { margin: 0 0 8px; } .body ul, .body ol { margin: 0 0 8px; padding-left: 20px; } .body h4 { margin: 10px 0 4px; font-size: 14px; }
.body a { color: #0a58ca; }
.row { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
button.btn { font: inherit; font-size: 14px; border-radius: 8px; padding: 8px 14px; cursor: pointer; border: 1px solid #d0d0d5; background: #fff; color: #1d1d1f; }
button.primary { background: #1d1d1f; color: #fff; border-color: #1d1d1f; }
button.btn:disabled { opacity: .55; cursor: default; }
.msg { color: #444; } .err { color: #b3261e; }
/* ---- Motion: short, soft and one-off. Nothing loops except the slow loading shimmer. ---- */
.collider { --ease: cubic-bezier(.2, .7, .2, 1); --skel: #ececf0; --skel-hi: #f7f7f9; }
.view.enter { animation: fade .22s var(--ease) both; }
.view.enter .body > *, .view.enter .body li, .view.enter .via, .view.enter .row, .view.enter h3, .view.enter .meta {
  animation: rise .34s var(--ease) both; animation-delay: calc(min(var(--i, 0), 12) * 45ms + 40ms); }
.view.enter .body > ul, .view.enter .body > ol { animation: none; }
.view.enter .meta { --i: 1; } .view.enter .via { --i: 13; } .view.enter .row { --i: 14; }
@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(4px); } }
button.btn, .icon { transition: background-color .18s var(--ease), color .18s var(--ease), border-color .18s var(--ease),
  opacity .18s var(--ease), transform .12s var(--ease); }
button.btn:not(:disabled):hover { border-color: #a8a8b0; } button.primary:not(:disabled):hover { background: #3a3a3c; border-color: #3a3a3c; }
button.btn:not(:disabled):active, .icon:active { transform: scale(.97); }
.icon:hover { color: #1d1d1f; }
button.btn:focus-visible, .icon:focus-visible { outline: 2px solid #0a58ca; outline-offset: 2px; }
button.done { animation: done .36s var(--ease); }
@keyframes done { 0% { transform: scale(.96); } 60% { transform: scale(1.02); } 100% { transform: none; } }
.err { animation: fade .2s var(--ease) both; }
.hl { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; font-size: 13px; color: #555; }
.hl-text { flex: 1; min-width: 0; }
.hl-dot { width: 10px; height: 10px; border-radius: 3px; background: rgba(255, 196, 0, .55); flex: none; }
.hl.off .hl-dot { background: #d0d0d5; }
button.link { font: inherit; font-size: 13px; border: 0; background: none; padding: 2px 4px; color: #0a58ca; cursor: pointer;
  border-radius: 4px; transition: background-color .18s var(--ease); }
button.link:hover { background: rgba(10, 88, 202, .08); }
button.link:focus-visible { outline: 2px solid #0a58ca; outline-offset: 1px; }
.kps { margin-top: 6px; font-size: 13px; }
.kps summary { cursor: pointer; color: #555; list-style: none; padding: 2px 0; }
.kps summary::before { content: "▸"; display: inline-block; margin-right: 6px; transition: transform .18s var(--ease); }
.kps[open] summary::before { transform: rotate(90deg); }
.kps ol { margin: 6px 0 0; padding-left: 20px; display: grid; gap: 6px; }
.kps[open] ol { animation: rise .26s var(--ease) both; }
a.kp { color: inherit; text-decoration: none; border-radius: 4px; padding: 1px 3px; margin: -1px -3px;
  background: linear-gradient(rgba(255, 196, 0, .28), rgba(255, 196, 0, .28)) no-repeat 0 100% / 0 100%;
  transition: background-size .25s var(--ease); }
a.kp:hover, a.kp:focus-visible { background-size: 100% 100%; outline: none; }
.kps li.missing { color: #8e8e93; }
.view.enter .hl { animation: rise .34s var(--ease) both; animation-delay: calc(13 * 45ms + 40ms); }
.loading { display: grid; gap: 8px; }
.skel { height: 11px; border-radius: 6px; background: linear-gradient(90deg, var(--skel) 0%, var(--skel-hi) 50%, var(--skel) 100%);
  background-size: 200% 100%; animation: shimmer 1.8s ease-in-out infinite; }
.skel.title { height: 15px; width: 70%; margin-bottom: 4px; } .skel.short { width: 55%; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
.ex { display: flex; gap: 6px; margin-top: 12px; }
.ex input { flex: 1; min-width: 0; font: inherit; font-size: 14px; padding: 7px 10px; border-radius: 8px;
  border: 1px solid #d0d0d5; background: transparent; color: inherit; transition: border-color .18s var(--ease); }
.ex input:focus { outline: none; border-color: #0a58ca; }
.ex-out { margin-top: 8px; font-size: 14px; animation: rise .26s var(--ease) both; }
.ex-out p { margin: 0 0 6px; } .ex-term { font-weight: 600; }
.gl { margin-top: 8px; font-size: 13px; }
.gl summary { cursor: pointer; color: #555; list-style: none; padding: 2px 0; }
.gl summary::before { content: "▸"; display: inline-block; margin-right: 6px; transition: transform .18s var(--ease); }
.gl[open] summary::before { transform: rotate(90deg); }
.gl dl { margin: 6px 0 0; } .gl dt { font-weight: 600; margin-top: 6px; } .gl dd { margin: 0; color: #444; }
.gl dd p { margin: 0; }
.ex-term.q, .gl dt.q { font-weight: 600; font-style: italic; }
.view.enter .ex { animation: rise .34s var(--ease) both; animation-delay: calc(14 * 45ms + 40ms); }
.body .term { text-decoration: underline dotted rgba(10, 88, 202, .7); text-decoration-thickness: 1.5px;
  text-underline-offset: 3px; cursor: help; border-radius: 3px; transition: background-color .18s var(--ease); }
.body .term:hover, .body .term:focus-visible { background: rgba(10, 88, 202, .08); outline: none; }
.tip { position: fixed; z-index: 10; max-width: 260px; padding: 8px 10px; border-radius: 8px; font-size: 13px; line-height: 1.45;
  background: #1d1d1f; color: #f2f2f7; box-shadow: 0 4px 16px rgba(0,0,0,.2); pointer-events: none; animation: fade .15s var(--ease) both; }
.tip b { display: block; margin-bottom: 2px; }
.th-label { display: block; margin-top: 14px; font-size: 13px; color: #555; }
textarea.thoughts { display: block; width: 100%; min-height: 72px; margin-top: 4px; resize: vertical; font: inherit; font-size: 14px;
  padding: 8px 10px; border-radius: 8px; border: 1px solid #d0d0d5; background: transparent; color: inherit;
  transition: border-color .18s var(--ease); }
textarea.thoughts:focus { outline: none; border-color: #0a58ca; }
@media (prefers-reduced-motion: reduce) {
  .collider *, .collider *::before, .collider *::after { animation: none !important; transition: none !important; }
}
/* ---- OLED dark: true black background so unlit pixels stay off, dim surfaces, no large bright areas ---- */
.collider { background: #000; color: #e5e5ea; color-scheme: dark; position: relative; isolation: isolate; overflow: hidden;
  --skel: #121214; --skel-hi: #1c1c1f; }
.meta, .msg, .hl, .kps summary, .gl summary, .th-label { color: #8e8e93; } .kps li.missing { color: #545458; }
.via { background: #0e0e10; color: #a1a1a6; } .via.fell { background: #1f1a00; color: #e6c200; }
button.btn { background: #0b0b0d; color: #e5e5ea; border-color: #2a2a2e; }
button.btn:not(:disabled):hover { border-color: #48484c; background: #111114; }
button.primary { background: #d8d8de; color: #000; border-color: #d8d8de; }
button.primary:not(:disabled):hover { background: #f2f2f7; border-color: #f2f2f7; }
.body a, button.link { color: #6aa6ff; } button.link:hover { background: rgba(106, 166, 255, .1); }
.err { color: #ff6961; } .icon { color: #8e8e93; } .icon:hover { color: #e5e5ea; }
.hl.off .hl-dot { background: #3a3a3c; }
.body .term { text-decoration-color: rgba(106, 166, 255, .75); } .body .term:hover, .body .term:focus-visible { background: rgba(106, 166, 255, .1); }
.tip { background: #0e0e10; color: #e5e5ea; border: 1px solid #2a2a2e; box-shadow: 0 6px 20px rgba(0, 0, 0, .8); }
.ex input, textarea.thoughts { border-color: #2a2a2e; background: #050506; } .gl dd { color: #c7c7cc; }
/* Background: two faint, slow-drifting glows. Very dim so the screen stays mostly black; off with reduced motion. */
.collider::before { content: ""; position: absolute; inset: -30%; z-index: -1; pointer-events: none;
  background: radial-gradient(38% 28% at 22% 12%, rgba(70, 100, 255, .10), transparent 70%),
    radial-gradient(32% 24% at 82% 62%, rgba(255, 160, 40, .05), transparent 70%),
    radial-gradient(30% 30% at 38% 96%, rgba(140, 70, 255, .07), transparent 70%);
  animation: drift 48s ease-in-out infinite alternate; will-change: transform; }
@keyframes drift { 50% { transform: translate3d(5%, 3%, 0) rotate(6deg); } 100% { transform: translate3d(-4%, 6%, 0) rotate(-5deg); } }
@media (prefers-reduced-motion: reduce) { .collider::before { animation: none !important; } }
}`;

function highlightRow(state: PanelState): string {
  const total = state.result?.highlights?.length ?? 0;
  if (!total) return "";
  if (state.highlightsOn === false) {
    return `<div class="hl off"><span class="hl-dot"></span><span class="hl-text">Highlights are off</span>
      <button class="link" data-act="hl-toggle">Show</button></div>`;
  }
  const n = state.highlighted ?? 0;
  if (!n) {
    return `<div class="hl off"><span class="hl-dot"></span><span class="hl-text">Couldn't find the key passages on this page</span></div>`;
  }
  const found = new Set(state.foundIdx ?? []);
  const points = (state.result?.highlights ?? []).map((q, i) => found.has(i)
    ? `<li><a class="kp" href="#" data-kp="${i}" title="Show this sentence in the article">${esc(q)}</a></li>`
    : `<li class="missing" title="Not found on this page">${esc(q)}</li>`).join("");
  return `<div class="hl"><span class="hl-dot"></span><span class="hl-text">${n} key passage${n === 1 ? "" : "s"} highlighted on the page</span>
    <button class="link" data-act="hl-next">Next ↓</button><button class="link" data-act="hl-toggle">Hide</button></div>
    <details class="kps" open><summary>Key points in the article</summary><ol>${points}</ol></details>`;
}

function explainBlock(state: PanelState, enabled: boolean): string {
  if (!enabled) return "";
  const x = state.explain;
  let out = "";
  if (x?.status === "loading") out = `<div class="ex-out"><p class="msg">${x.question ? "Thinking about your question…" : `Looking up “${esc(x.term)}”…`}</p></div>`;
  else if (x?.status === "error") out = `<div class="ex-out"><p class="err">${esc(x.error ?? "Couldn't explain that")}</p></div>`;
  else if (x?.status === "ready") out = `<div class="ex-out"><p class="ex-term${x.question ? " q" : ""}">${esc(x.term)}</p>${mdToHtml(x.explanation_md ?? "")}</div>`;
  const earlier = state.glossary ?? [];
  const gl = earlier.length
    ? `<details class="gl"><summary>Glossary (${earlier.length})</summary><dl>${earlier
        .map((g) => `<dt${g.question ? ' class="q"' : ""}>${esc(g.term)}</dt><dd>${mdToHtml(g.explanation_md)}</dd>`).join("")}</dl></details>`
    : "";
  return `<form class="ex"><input type="text" name="term" maxlength="500" placeholder="Explain a word, or ask a question…"
      aria-label="Explain a word, or ask a question about the article" autocomplete="off"><button class="btn">Explain</button></form>${out}${gl}`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function renderPanel(root: HTMLElement, state: PanelState, actions: PanelActions): void {
  const a = state.article;
  const r = state.result;
  let content = "";
  if (state.status === "idle") {
    content = `<p class="msg">Open a news article, then summarise it.</p>
      <div class="row"><button class="btn primary" data-act="summarise">Summarise this page</button></div>`;
  } else if (state.status === "loading") {
    content = `<div class="loading" aria-busy="true">
        <p class="msg">${state.progress ? `${esc(state.progress)}… (on this laptop, this takes a minute or two)` : "Reading and summarising…"}</p>
        <div class="skel title"></div><div class="skel"></div><div class="skel"></div><div class="skel short"></div>
      </div>`;
  } else if (state.status === "error") {
    content = `<p class="err">${esc(state.error ?? "Something went wrong")}</p>
      <div class="row"><button class="btn" data-act="summarise">Try again</button></div>`;
  } else if (a && r) {
    const savedLabel = state.saved === "saving" ? "Saving…" : state.thoughtsDirty ? "Save thoughts to note"
      : state.saved === "yes" ? "Saved ✓" : "Save to Obsidian";
    content = `<h3>${esc(a.title)}</h3>
      <div class="meta">${esc(a.source ?? "")}</div>
      <div class="body">${mdToHtml(r.summary_md)}</div>
      ${highlightRow(state)}
      ${explainBlock(state, !!actions.explain)}
      ${actions.setThoughts && !state.noSave ? `<label class="th-label" for="collider-thoughts">My thoughts</label>
        <textarea class="thoughts" id="collider-thoughts" placeholder="Write what you think about this article. It's saved with the note."></textarea>` : ""}
      <span class="via${r.fell_back ? " fell" : ""}">via ${esc(r.model)}${r.fell_back ? " — Gemini limit reached" : ""}</span>
      ${state.saveError ? `<p class="err">${esc(state.saveError)}</p>` : ""}
      <div class="row">
        ${state.noSave ? "" : `<button class="btn primary" data-act="save" ${state.saved && state.saved !== "no" && !state.thoughtsDirty ? "disabled" : ""}>${savedLabel}</button>`}
        <button class="btn${state.noSave ? " primary" : ""}" data-act="regenerate">Regenerate</button>
      </div>`;
  }
  // Animate only real changes: a new state slides in; re-drawing the same state (e.g. while saving) stays still.
  const fresh = root.dataset.status !== state.status;
  const justSaved = state.saved === "yes" && root.dataset.saved !== "yes";
  root.dataset.status = state.status;
  root.dataset.saved = state.saved ?? "";
  root.innerHTML = `<div class="collider">
    <div class="top"><span class="brand">Collider</span>
      <button class="icon" title="Settings" data-act="settings">⚙</button>
      ${actions.close ? `<button class="icon" title="Close" data-act="close">✕</button>` : ""}
    </div><div class="view${fresh ? " enter" : ""}">${content}</div></div>`;
  root.querySelectorAll<HTMLElement>(".body > *, .body li").forEach((el, i) => el.style.setProperty("--i", String(i)));
  const body = root.querySelector<HTMLElement>(".body");
  if (body && r?.terms?.length) underlineTerms(body, r.terms);
  // Key points: hovering one shows its sentence in the article (after a short pause, so moving the
  // mouse across the list doesn't jerk the page); clicking jumps there straight away.
  root.querySelectorAll<HTMLElement>("[data-kp]").forEach((el) => {
    const i = Number(el.dataset.kp);
    let t: ReturnType<typeof setTimeout> | undefined;
    el.addEventListener("mouseenter", () => { t = setTimeout(() => actions.focusPoint?.(i, true), 250); });
    el.addEventListener("mouseleave", () => clearTimeout(t));
    el.addEventListener("focus", () => actions.focusPoint?.(i, true));
    el.addEventListener("click", (e) => { e.preventDefault(); clearTimeout(t); actions.focusPoint?.(i, true); });
  });
  root.querySelector<HTMLFormElement>("form.ex")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = root.querySelector<HTMLInputElement>("form.ex input");
    const term = (input?.value ?? "").replace(/\s+/g, " ").trim();
    if (term) actions.explain?.(term);
  });
  const ta = root.querySelector<HTMLTextAreaElement>("textarea.thoughts");
  if (ta) {
    ta.value = state.thoughts ?? ""; // set as a value, never as HTML
    ta.addEventListener("input", () => {
      actions.setThoughts?.(ta.value);
      // Don't redraw while typing (that would drop the cursor); just let the note be saved again.
      const btn = root.querySelector<HTMLButtonElement>('[data-act="save"]');
      if (btn && state.saved === "yes") { btn.disabled = false; btn.textContent = "Save thoughts to note"; }
    });
  }
  if (justSaved && state.status === "ready") root.querySelector('[data-act="save"]')?.classList.add("done");
  root.querySelectorAll<HTMLElement>("[data-act]").forEach((el) => {
    el.addEventListener("click", () => {
      const act = el.dataset.act;
      if (act === "summarise") actions.summarise(false);
      else if (act === "regenerate") actions.summarise(true);
      else if (act === "save") actions.save();
      else if (act === "settings") actions.openSettings();
      else if (act === "close") actions.close?.();
      else if (act === "hl-toggle") actions.toggleHighlights?.();
      else if (act === "hl-next") actions.nextHighlight?.();
    });
  });
}

/** Move the answer on screen into the glossary (newest first, at most 5, no repeats). */
export function withLookup(s: PanelState): PanelState["glossary"] {
  const x = s.explain;
  const list = s.glossary ?? [];
  if (x?.status !== "ready" || !x.explanation_md) return list;
  return [{ term: x.term, explanation_md: x.explanation_md, question: x.question }, ...list.filter((g) => g.term.toLowerCase() !== x.term.toLowerCase())];
}

/** Underline the first appearance of each key term in the summary. Works on text nodes, so nothing is parsed as HTML. */
function underlineTerms(body: HTMLElement, terms: { term: string; note: string }[]): void {
  const doc = body.ownerDocument;
  const sorted = [...terms].sort((a, b) => b.term.length - a.term.length); // longer phrases win over words inside them
  for (const t of sorted) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${t.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu");
    const walker = doc.createTreeWalker(body, 4 /* SHOW_TEXT */);
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      if (n.parentElement?.closest(".term, a, code")) continue;
      const m = re.exec(n.nodeValue ?? "");
      if (!m) continue;
      const text = n.nodeValue ?? "";
      const span = doc.createElement("span");
      span.className = "term";
      span.tabIndex = 0;
      span.setAttribute("data-note", t.note);
      span.setAttribute("data-term", t.term);
      span.textContent = m[0];
      const parent = n.parentNode!;
      parent.insertBefore(doc.createTextNode(text.slice(0, m.index)), n);
      parent.insertBefore(span, n);
      parent.insertBefore(doc.createTextNode(text.slice(m.index + m[0].length)), n);
      parent.removeChild(n);
      break;
    }
  }
  let tip: HTMLElement | null = null;
  const hide = () => { tip?.remove(); tip = null; };
  const show = (el: HTMLElement) => {
    hide();
    tip = doc.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "tooltip");
    const head = doc.createElement("b");
    head.textContent = el.getAttribute("data-term") ?? "";
    tip.append(head, doc.createTextNode(el.getAttribute("data-note") ?? ""));
    body.append(tip);
    const r = el.getBoundingClientRect?.();
    if (!r) return;
    const w = Math.min(260, (doc.defaultView?.innerWidth ?? 300) - 16);
    tip.style.left = Math.max(8, Math.min(r.left, (doc.defaultView?.innerWidth ?? 0) - w - 8)) + "px";
    const below = r.bottom + 6;
    const h = tip.offsetHeight || 60;
    tip.style.top = (below + h > (doc.defaultView?.innerHeight ?? 1e9) ? Math.max(8, r.top - h - 6) : below) + "px";
  };
  body.querySelectorAll<HTMLElement>(".term").forEach((el) => {
    el.addEventListener("mouseenter", () => show(el));
    el.addEventListener("focus", () => show(el));
    el.addEventListener("mouseleave", hide);
    el.addEventListener("blur", hide);
    el.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Escape") hide(); });
  });
}
