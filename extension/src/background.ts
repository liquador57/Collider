import { ensureAlarm } from "./alarm.ts";
import { apiClient } from "./api.ts";
import { clientFor, NO_SAVING } from "./direct.ts";
import { explainCache, summaryCache, type CacheEntry } from "./cache.ts";
import { DEVICE, ext, getConfig, setConfig, TARGET } from "./ext.ts";
import { obsidianClient } from "./obsidian.ts";
import { syncOnce, updateThoughtsInVault, type SyncResult } from "./sync.ts";
import { autoRunAllowed, checkSwitch } from "./switch.ts";
import { ensureContent, setAutoRunScript } from "./inject.ts";
import { isQuestion } from "./explain.ts";
import { LocalError, summariseLocally } from "./local.ts";

const cache = summaryCache(ext.storage.local);
const explained = explainCache(ext.storage.local);
const action = ext.action ?? ext.browserAction;
const inflight = new Map<string, Promise<any>>();

// ---- Desktop on/off switch (laptop only) ----
// Off by default. While off, Alt+Shift+S, the toolbar panel and auto-summary do nothing.
const OFF_MESSAGE = "Collider is off. Turn it on with the Collider shortcut on your desktop.";
let switchOn: boolean | null = null;

/** The page-load hook exists only while auto-summary can actually run, so normal browsing costs nothing. */
async function updateAutoRunHook() {
  if (TARGET !== "chrome") return;
  const cfg = await getConfig();
  await setAutoRunScript(ext.scripting, autoRunAllowed(switchOn === true, cfg.autoRun)).catch(() => {});
}

async function applySwitch(on: boolean) {
  await ext.sidePanel?.setOptions?.({ enabled: on }).catch(() => {});
  await ext.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: on }).catch(() => {});
  await action.setPopup({ popup: on ? "" : "off.html" });
  const s = on ? "on" : "off";
  await action.setIcon({ path: { 16: `icons/${s}-16.png`, 32: `icons/${s}-32.png`, 48: `icons/${s}-48.png` } }).catch(() => {});
  await action.setTitle({ title: on ? "Collider: summarise this article (Alt+Shift+S)" : "Collider is off" });
  if (on) {
    await action.setBadgeText({ text: "" });
    runSync();
  } else {
    await action.setBadgeText({ text: "off" });
    await action.setBadgeBackgroundColor?.({ color: "#6b6b70" });
  }
  await updateAutoRunHook();
}

async function refreshSwitch(): Promise<boolean> {
  if (TARGET !== "chrome") return true; // the tablet has no desktop switch
  // Just summaries mode has no desktop switch: Collider is simply on.
  const on = (await getConfig()).mode === "simple" ? true : await checkSwitch();
  if (on !== switchOn) {
    switchOn = on;
    await applySwitch(on);
  }
  return on;
}

async function api() {
  return clientFor(await getConfig());
}

async function tabUrl(tabId: number): Promise<string> {
  const tab = await ext.tabs.get(tabId);
  if (!tab?.url || !/^https?:/.test(tab.url)) throw new Error("Couldn't find an article here");
  return tab.url;
}

/** Highlight the summary's key passages in the tab. Returns how many were found on the page. */
async function applyHighlights(tabId: number, entry: CacheEntry | null): Promise<{ found: number; foundIdx: number[] }> {
  const none = { found: 0, foundIdx: [] as number[] };
  const quotes = entry?.result?.highlights ?? [];
  if (!quotes.length || !(await getConfig()).highlights) return none;
  try {
    await ensureContent(ext, TARGET, tabId);
    const r = await ext.tabs.sendMessage(tabId, { type: "highlight", quotes });
    return { found: r?.found ?? 0, foundIdx: r?.foundIdx ?? [] };
  } catch { return none; }
}

type PanelEntry = CacheEntry & { saved?: boolean; highlighted: number; foundIdx: number[]; highlightsOn: boolean; noSave: boolean };

async function withHighlights(tabId: number, entry: CacheEntry): Promise<PanelEntry> {
  const cfg = await getConfig();
  const on = cfg.highlights;
  const h = on ? await applyHighlights(tabId, entry) : { found: 0, foundIdx: [] };
  return { ...entry, highlighted: h.found, foundIdx: h.foundIdx, highlightsOn: on, noSave: cfg.mode === "simple" };
}

export async function summariseTab(tabId: number, force = false): Promise<PanelEntry> {
  return withHighlights(tabId, await summariseOnly(tabId, force));
}

async function summariseOnly(tabId: number, force = false): Promise<CacheEntry & { saved?: boolean }> {
  if (!(await refreshSwitch())) throw new Error(OFF_MESSAGE);
  const url = await tabUrl(tabId);
  if (!force) {
    const hit = await cache.get(url);
    if (hit) return hit;
  }
  const key = url + (force ? "#force" : "");
  if (inflight.has(key)) return inflight.get(key)!;
  const job = (async () => {
    let resp: any;
    // Inject the reader and ask it for the article; if nothing answers, inject a fresh copy once more.
    for (let attempt = 0; ; attempt++) {
      await ensureContent(ext, TARGET, tabId);
      try {
        resp = await ext.tabs.sendMessage(tabId, { type: "extract" });
        break;
      } catch (e) {
        if (attempt >= 1) {
          console.warn("Collider: the page didn't answer", e);
          throw new Error("Couldn't read this page. Reload it and try again.");
        }
      }
    }
    if (!resp?.article) throw new Error("Couldn't find an article here");
    const result = await summariseArticle(resp.article, tabId);
    // Regenerating keeps what you wrote in My thoughts.
    const entry = { article: resp.article, result, saved: false, thoughts: (await cache.get(url))?.thoughts };
    await cache.put(url, entry);
    return entry;
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

/** The context paragraph lives on the backend; keep a copy for a few minutes so local summaries don't ask every time. */
let context: { text: string; at: number } | null = null;
async function contextParagraph(): Promise<string> {
  if (context && Date.now() - context.at < 5 * 60e3) return context.text;
  const text = (await (await api()).getSettings()).context_paragraph;
  context = { text, at: Date.now() };
  return text;
}

/** Gemini through the backend, or the model in LM Studio when that is chosen in settings (laptop only). */
async function summariseArticle(article: any, tabId: number) {
  const cfg = await getConfig();
  if (TARGET !== "chrome" || cfg.summariser !== "local") return (await api()).summarise(article, DEVICE);
  const progress = (text: string) => ext.runtime.sendMessage({ type: "summary-progress", tabId, text }).catch(() => {});
  try {
    return await summariseLocally(article, await contextParagraph(), { url: cfg.localUrl, onStep: progress });
  } catch (e) {
    if (e instanceof LocalError) {
      throw new Error(`${e.message} Start LM Studio's server with the Qwen model loaded, or switch back to Gemini in Collider's settings.`);
    }
    throw e;
  }
}

/** Explain one word or phrase from the article in this tab. Sends only the term, its sentence, the title and url. */
async function explainTerm(tabId: number, term: string, sentence: string) {
  if (!(await refreshSwitch())) throw new Error(OFF_MESSAGE);
  // Typed questions are answered from the article; words and phrases get the short explanation.
  if (!sentence && isQuestion(term)) return askQuestion(tabId, term);
  const url = await tabUrl(tabId);
  const hit = await explained.get(term, url);
  if (hit) return hit;
  const key = "explain:" + url + "\n" + term.toLowerCase();
  if (inflight.has(key)) return inflight.get(key)!;
  const job = (async () => {
    const tab = await ext.tabs.get(tabId);
    const title = (await cache.get(url))?.article?.title || tab?.title || "";
    const result = await (await api()).explain({ term, sentence: String(sentence ?? "").slice(0, 400), title, url });
    await explained.put(term, url, result);
    return result;
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

/** Answer a question about the article in this tab. Needs the article text, read fresh from the page. */
async function askQuestion(tabId: number, question: string) {
  const url = await tabUrl(tabId);
  const hit = await explained.get("?" + question, url);
  if (hit) return { ...hit, question: true };
  const key = "ask:" + url + "\n" + question.toLowerCase();
  if (inflight.has(key)) return inflight.get(key)!;
  const job = (async () => {
    let resp: any;
    for (let attempt = 0; ; attempt++) {
      await ensureContent(ext, TARGET, tabId);
      try { resp = await ext.tabs.sendMessage(tabId, { type: "extract" }); break; } catch {
        if (attempt >= 1) throw new Error("Couldn't read this page. Reload it and try again.");
      }
    }
    if (!resp?.article?.text) throw new Error("Couldn't find an article here");
    const r = await (await api()).ask({ question, title: resp.article.title, url, text: resp.article.text });
    const result = { term: question, explanation_md: r.answer_md, model: r.model, fell_back: r.fell_back };
    await explained.put("?" + question, url, result);
    return { ...result, question: true };
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

async function saveTab(tabId: number) {
  if ((await getConfig()).mode === "simple") throw new Error(NO_SAVING);
  const url = await tabUrl(tabId);
  const hit = await cache.get(url);
  if (!hit) throw new Error("Summarise the article first.");
  const { note } = await (await api()).save(hit.article, hit.result, DEVICE, hit.thoughts ?? "");
  await cache.put(url, { ...hit, saved: true } as CacheEntry);
  if (note?.synced_to_obsidian_at) {
    // Already in the vault: Collider won't rewrite the note, but it does update your thoughts in it.
    const cfg = await getConfig();
    if (TARGET !== "chrome" || !cfg.obsidianKey) throw new Error("This note is already in Obsidian. Add your thoughts there, or save them from the laptop.");
    const found = await updateThoughtsInVault(obsidianClient(cfg.obsidianUrl, cfg.obsidianKey), cfg.folder || "News", note.url_hash, hit.thoughts ?? "");
    if (!found) throw new Error("Couldn't find this note in your vault. Was it moved or renamed?");
  }
  await afterSave();
}

// ---- Obsidian sync (laptop only) ----
let syncing: Promise<SyncResult> | null = null;

async function runSync(): Promise<SyncResult> {
  if (TARGET !== "chrome") return { written: 0, pending: 0, error: "Obsidian sync runs on the laptop." };
  if (syncing) return syncing;
  syncing = (async () => {
    const cfg = await getConfig();
    if (cfg.mode === "simple") return { written: 0, pending: 0, error: NO_SAVING };
    if (!cfg.backendUrl || !cfg.token) return { written: 0, pending: 0, error: "Add the backend URL and token first." };
    if (!cfg.obsidianKey) return { written: 0, pending: 0, error: "Add your Obsidian Local REST API key in settings." };
    const client = apiClient(cfg);
    const result = await syncOnce(client, obsidianClient(cfg.obsidianUrl, cfg.obsidianKey), cfg.folder || "News",
      async (note, existing) => (await client.categorise(note.title, note.summary_md, existing)).category);
    if (switchOn) {
      await action.setBadgeText({ text: result.pending ? String(result.pending) : "" });
      if (result.pending) await action.setBadgeBackgroundColor?.({ color: "#7a5800" });
    }
    return result;
  })();
  try { return await syncing; } catch (e) { return { written: 0, pending: 0, error: (e as Error).message }; } finally { syncing = null; }
}

const afterSave = async () => { await runSync(); };

if (TARGET === "chrome") {
  ensureAlarm(ext.alarms, "collider-sync", 15).catch(() => {});
  ext.alarms.onAlarm.addListener((a: any) => { if (a.name === "collider-sync") runSync(); });
  ext.runtime.onStartup.addListener(() => { runSync(); });
  ext.runtime.onInstalled.addListener(() => { runSync(); });
  // Notice the desktop switch quickly: on wake, every 30 s, and whenever you change tabs.
  ensureAlarm(ext.alarms, "collider-switch", 0.5).catch(() => {});
  ext.alarms.onAlarm.addListener((a: any) => { if (a.name === "collider-switch") refreshSwitch(); });
  ext.tabs.onActivated.addListener(() => { refreshSwitch(); });
  ext.storage.onChanged.addListener((changes: any, area: string) => {
    if (area !== "local" || !changes.config) return;
    context = null; // the context paragraph or mode may have changed
    // Switching between Just summaries and full mode turns the desktop switch requirement on or off.
    refreshSwitch().then(updateAutoRunHook);
  });
  refreshSwitch();
}

// First install with nothing set up yet: open settings so the Gemini key can be pasted in.
ext.runtime.onInstalled.addListener((details: any) => {
  if (details?.reason !== "install") return;
  getConfig().then((cfg) => {
    if (cfg.mode === "simple" && !cfg.geminiKey) ext.runtime.openOptionsPage();
  }).catch(() => {});
});

ext.runtime.onMessage.addListener((msg: any, sender: any, sendResponse: (r: unknown) => void) => {
  const tabId: number | undefined = msg?.tabId ?? sender?.tab?.id;
  const reply = (p: Promise<unknown>) => {
    p.then((r) => sendResponse(r ?? { ok: true })).catch((e: Error) => sendResponse({ error: e.message }));
    return true;
  };
  switch (msg?.type) {
    case "summarise-tab":
      return reply(summariseTab(tabId!, !!msg.force));
    case "cached-for-tab":
      return reply(tabUrl(tabId!).then((u) => cache.get(u))
        .then((hit) => (hit ? withHighlights(tabId!, hit) : { none: true })));
    case "set-highlights":
      return reply((async () => {
        await setConfig({ highlights: !!msg.on });
        if (!msg.on) {
          await ext.tabs.sendMessage(tabId!, { type: "clear-highlights" }).catch(() => {});
          return { found: 0, foundIdx: [] };
        }
        return applyHighlights(tabId!, await cache.get(await tabUrl(tabId!)));
      })());
    case "focus-highlight":
      return reply(ext.tabs.sendMessage(tabId!, { type: "focus-highlight", quote: msg.quote, scroll: msg.scroll }).catch(() => ({ ok: false })));
    case "next-highlight":
      return reply(ext.tabs.sendMessage(tabId!, { type: "next-highlight" }).catch(() => ({ index: -1 })));
    case "explain":
      return reply(explainTerm(tabId!, String(msg.term ?? ""), String(msg.sentence ?? "")));
    case "set-thoughts":
      return reply((async () => {
        const url = await tabUrl(tabId!);
        const hit = await cache.get(url);
        if (hit) await cache.put(url, { ...hit, thoughts: String(msg.text ?? "").slice(0, 20000) });
      })());
    case "save":
      return reply(saveTab(tabId!));
    case "sync-now":
      return reply(runSync());
    case "open-options":
      return reply(ext.runtime.openOptionsPage());
    case "switch-state":
      return reply(refreshSwitch().then((on) => ({ on })));
    case "page-loaded":
      // Auto-summary: only when the desktop switch is on AND auto-summary is ticked in settings.
      if (tabId != null && TARGET === "chrome") {
        // Check the free local setting first; only then ask the desktop switch.
        getConfig()
          .then(async (cfg) => (cfg.autoRun && autoRunAllowed(await refreshSwitch(), true) ? summariseTab(tabId) : null))
          .then((r) => r && action.setBadgeText({ tabId, text: "✓" }))
          .catch(() => {});
      }
      return false;
  }
  return false;
});

if (TARGET === "chrome") {
  // Toolbar button and Alt+Shift+S open the side panel beside the article, only while switched on.
  ext.commands.onCommand.addListener((command: string, tab: any) => {
    if (command !== "open-collider" || !tab?.id) return;
    // Must be called straight away (it needs the key press). While off, the panel is
    // disabled, so this does nothing; refreshSwitch() catches a switch turned on moments ago.
    ext.sidePanel.open({ tabId: tab.id }).catch(() => { refreshSwitch(); });
    if (switchOn === false) return;
    // If the panel is already open, ask it to summarise the current tab.
    setTimeout(() => ext.runtime.sendMessage({ type: "panel-summarise", tabId: tab.id }).catch(() => {}), 300);
  });
} else {
  // Firefox for Android: show the overlay on the page.
  action.onClicked.addListener((tab: any) => {
    if (!tab?.id) return;
    ensureContent(ext, TARGET, tab.id)
      .then(() => ext.tabs.sendMessage(tab.id, { type: "show-overlay" }))
      .catch(() => {});
  });
}
