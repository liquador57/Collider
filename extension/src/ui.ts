import { mdToHtml } from "./markdown.ts";
import type { Article, SummaryResult } from "../../supabase/functions/_shared/types.ts";

export interface PanelState {
  status: "idle" | "loading" | "ready" | "error";
  article?: Article;
  result?: SummaryResult;
  error?: string;
  saved?: "no" | "saving" | "yes";
  saveError?: string;
}

export interface PanelActions {
  summarise(force: boolean): void;
  save(): void;
  openSettings(): void;
  close?(): void;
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
.loading { display: grid; gap: 8px; }
.skel { height: 11px; border-radius: 6px; background: linear-gradient(90deg, var(--skel) 0%, var(--skel-hi) 50%, var(--skel) 100%);
  background-size: 200% 100%; animation: shimmer 1.8s ease-in-out infinite; }
.skel.title { height: 15px; width: 70%; margin-bottom: 4px; } .skel.short { width: 55%; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) {
  .collider *, .collider *::before, .collider *::after { animation: none !important; transition: none !important; }
}
@media (prefers-color-scheme: dark) {
  .collider { background: #1c1c1e; color: #f2f2f7; } .meta, .msg { color: #aeaeb2; }
  .via { background: #2c2c2e; color: #d1d1d6; } .via.fell { background: #3a3000; color: #ffd60a; }
  button.btn { background: #2c2c2e; color: #f2f2f7; border-color: #3a3a3c; } button.primary { background: #f2f2f7; color: #1c1c1e; }
  .body a { color: #64a8ff; } .err { color: #ff6961; } .icon { color: #aeaeb2; } .icon:hover { color: #f2f2f7; }
  .collider { --skel: #2c2c2e; --skel-hi: #3a3a3c; }
  button.btn:not(:disabled):hover { border-color: #636366; } button.primary:not(:disabled):hover { background: #d1d1d6; border-color: #d1d1d6; }
}`;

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
        <p class="msg">Reading and summarising…</p>
        <div class="skel title"></div><div class="skel"></div><div class="skel"></div><div class="skel short"></div>
      </div>`;
  } else if (state.status === "error") {
    content = `<p class="err">${esc(state.error ?? "Something went wrong")}</p>
      <div class="row"><button class="btn" data-act="summarise">Try again</button></div>`;
  } else if (a && r) {
    const savedLabel = state.saved === "yes" ? "Saved ✓" : state.saved === "saving" ? "Saving…" : "Save to Obsidian";
    content = `<h3>${esc(a.title)}</h3>
      <div class="meta">${esc(a.source ?? "")}</div>
      <div class="body">${mdToHtml(r.summary_md)}</div>
      <span class="via${r.fell_back ? " fell" : ""}">via ${esc(r.model)}${r.fell_back ? " — Gemini limit reached" : ""}</span>
      ${state.saveError ? `<p class="err">${esc(state.saveError)}</p>` : ""}
      <div class="row">
        <button class="btn primary" data-act="save" ${state.saved && state.saved !== "no" ? "disabled" : ""}>${savedLabel}</button>
        <button class="btn" data-act="regenerate">Regenerate</button>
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
  if (justSaved && state.status === "ready") root.querySelector('[data-act="save"]')?.classList.add("done");
  root.querySelectorAll<HTMLElement>("[data-act]").forEach((el) => {
    el.addEventListener("click", () => {
      const act = el.dataset.act;
      if (act === "summarise") actions.summarise(false);
      else if (act === "regenerate") actions.summarise(true);
      else if (act === "save") actions.save();
      else if (act === "settings") actions.openSettings();
      else if (act === "close") actions.close?.();
    });
  });
}
