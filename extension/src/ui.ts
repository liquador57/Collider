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
.spin { display: inline-block; width: 14px; height: 14px; border: 2px solid #ccc; border-top-color: #1d1d1f; border-radius: 50%; animation: s 0.8s linear infinite; vertical-align: -2px; margin-right: 6px; }
@keyframes s { to { transform: rotate(360deg); } }
@media (prefers-color-scheme: dark) {
  .collider { background: #1c1c1e; color: #f2f2f7; } .meta, .msg { color: #aeaeb2; }
  .via { background: #2c2c2e; color: #d1d1d6; } .via.fell { background: #3a3000; color: #ffd60a; }
  button.btn { background: #2c2c2e; color: #f2f2f7; border-color: #3a3a3c; } button.primary { background: #f2f2f7; color: #1c1c1e; }
  .body a { color: #64a8ff; } .err { color: #ff6961; } .icon { color: #aeaeb2; }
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
    content = `<p class="msg"><span class="spin"></span>Reading and summarising…</p>`;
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
  root.innerHTML = `<div class="collider">
    <div class="top"><span class="brand">Collider</span>
      <button class="icon" title="Settings" data-act="settings">⚙</button>
      ${actions.close ? `<button class="icon" title="Close" data-act="close">✕</button>` : ""}
    </div>${content}</div>`;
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
