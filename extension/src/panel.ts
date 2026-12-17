// Brave side panel: shows the summary beside the article.
import { ext } from "./ext.ts";
import { isQuestion } from "./explain.ts";
import { PANEL_CSS, renderPanel, withLookup, type PanelState } from "./ui.ts";

const style = document.createElement("style");
style.textContent = PANEL_CSS;
document.head.appendChild(style);
const root = document.getElementById("app")!;
let state: PanelState = { status: "idle" };
let tabId: number | undefined;

let thoughtsTimer: ReturnType<typeof setTimeout> | undefined;
/** Store what's in the My thoughts box now (it's kept with the cached summary for this article). */
async function flushThoughts() {
  clearTimeout(thoughtsTimer);
  if (state.status === "ready") await ext.runtime.sendMessage({ type: "set-thoughts", tabId, text: state.thoughts ?? "" });
}
const draw = () => renderPanel(root, state, actions);

async function activeTabId(): Promise<number | undefined> {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

const actions = {
  async summarise(force: boolean) {
    tabId = await activeTabId();
    state = { status: "loading" }; draw();
    const r = await ext.runtime.sendMessage({ type: "summarise-tab", tabId, force });
    state = r?.error ? { status: "error", error: r.error } : { status: "ready", ...r, saved: r.saved ? "yes" : "no" };
    draw();
  },
  async save() {
    await flushThoughts();
    state = { ...state, saved: "saving", saveError: undefined }; draw();
    const r = await ext.runtime.sendMessage({ type: "save", tabId });
    state = r?.error ? { ...state, saved: "no", saveError: r.error } : { ...state, saved: "yes", thoughtsDirty: false };
    draw();
  },
  openSettings() { ext.runtime.openOptionsPage(); },
  async toggleHighlights() {
    const on = state.highlightsOn === false;
    const r = await ext.runtime.sendMessage({ type: "set-highlights", tabId, on });
    state = { ...state, highlightsOn: on, highlighted: r?.found ?? 0, foundIdx: r?.foundIdx ?? [] }; draw();
  },
  nextHighlight() { ext.runtime.sendMessage({ type: "next-highlight", tabId }); },
  async explain(term: string) {
    const glossary = withLookup(state);
    state = { ...state, glossary, explain: { term, status: "loading", question: isQuestion(term) } }; draw();
    const r = await ext.runtime.sendMessage({ type: "explain", tabId, term, sentence: "" });
    state = r?.error
      ? { ...state, explain: { term, status: "error", error: r.error } }
      : { ...state, explain: { term: r.term ?? term, status: "ready", explanation_md: r.explanation_md, question: !!r.question } };
    draw();
    root.querySelector<HTMLInputElement>("form.ex input")?.focus();
  },
  setThoughts(text: string) {
    state = { ...state, thoughts: text, thoughtsDirty: state.saved === "yes" || state.thoughtsDirty };
    clearTimeout(thoughtsTimer);
    thoughtsTimer = setTimeout(flushThoughts, 500);
  },
  focusPoint(quote: number, scroll: boolean) { ext.runtime.sendMessage({ type: "focus-highlight", tabId, quote, scroll }); },
};

/** On tab switch or page load, show a cached summary if there is one (no quota spent). */
async function showCachedForActiveTab() {
  tabId = await activeTabId();
  const r = await ext.runtime.sendMessage({ type: "cached-for-tab", tabId });
  state = r && !r.none && !r.error ? { status: "ready", ...r, saved: r.saved ? "yes" : "no" } : { status: "idle" };
  draw();
}

ext.tabs.onActivated.addListener(showCachedForActiveTab);
ext.tabs.onUpdated.addListener((id: number, info: any) => {
  if (id === tabId && info.status === "complete") showCachedForActiveTab();
});
ext.runtime.onMessage.addListener((msg: any) => {
  if (msg?.type === "panel-summarise") actions.summarise(false);
  if (msg?.type === "summary-progress" && msg.tabId === tabId && state.status === "loading") {
    state = { ...state, progress: String(msg.text ?? "") }; draw();
  }
});

// Opening the panel (toolbar or Alt+Shift+S) summarises the current article straight away.
actions.summarise(false);
