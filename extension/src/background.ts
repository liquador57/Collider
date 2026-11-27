import { ensureAlarm } from "./alarm.ts";
import { apiClient } from "./api.ts";
import { summaryCache, type CacheEntry } from "./cache.ts";
import { DEVICE, ext, getConfig, TARGET } from "./ext.ts";
import { obsidianClient } from "./obsidian.ts";
import { syncOnce, type SyncResult } from "./sync.ts";

const cache = summaryCache(ext.storage.local);
const action = ext.action ?? ext.browserAction;
const inflight = new Map<string, Promise<any>>();

async function api() {
  return apiClient(await getConfig());
}

async function tabUrl(tabId: number): Promise<string> {
  const tab = await ext.tabs.get(tabId);
  if (!tab?.url || !/^https?:/.test(tab.url)) throw new Error("Couldn't find an article here");
  return tab.url;
}

export async function summariseTab(tabId: number, force = false): Promise<CacheEntry & { saved?: boolean }> {
  const url = await tabUrl(tabId);
  if (!force) {
    const hit = await cache.get(url);
    if (hit) return hit;
  }
  const key = url + (force ? "#force" : "");
  if (inflight.has(key)) return inflight.get(key)!;
  const job = (async () => {
    let resp: any;
    try {
      resp = await ext.tabs.sendMessage(tabId, { type: "extract" });
    } catch {
      throw new Error("Couldn't read this page. Reload it and try again.");
    }
    if (!resp?.article) throw new Error("Couldn't find an article here");
    const result = await (await api()).summarise(resp.article, DEVICE);
    const entry = { article: resp.article, result, saved: false };
    await cache.put(url, entry);
    return entry;
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

async function saveTab(tabId: number) {
  const url = await tabUrl(tabId);
  const hit = await cache.get(url);
  if (!hit) throw new Error("Summarise the article first.");
  await (await api()).save(hit.article, hit.result, DEVICE);
  await cache.put(url, { ...hit, saved: true } as CacheEntry);
  await afterSave();
}

// ---- Obsidian sync (laptop only) ----
let syncing: Promise<SyncResult> | null = null;

async function runSync(): Promise<SyncResult> {
  if (TARGET !== "chrome") return { written: 0, pending: 0, error: "Obsidian sync runs on the laptop." };
  if (syncing) return syncing;
  syncing = (async () => {
    const cfg = await getConfig();
    if (!cfg.backendUrl || !cfg.token) return { written: 0, pending: 0, error: "Add the backend URL and token first." };
    if (!cfg.obsidianKey) return { written: 0, pending: 0, error: "Add your Obsidian Local REST API key in settings." };
    const result = await syncOnce(apiClient(cfg), obsidianClient(cfg.obsidianUrl, cfg.obsidianKey), cfg.folder || "News");
    await action.setBadgeText({ text: result.pending ? String(result.pending) : "" });
    if (result.pending) await action.setBadgeBackgroundColor?.({ color: "#7a5800" });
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
}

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
      return reply(tabUrl(tabId!).then((u) => cache.get(u)).then((hit) => hit ?? { none: true }));
    case "save":
      return reply(saveTab(tabId!));
    case "sync-now":
      return reply(runSync());
    case "open-options":
      return reply(ext.runtime.openOptionsPage());
    case "article-ready":
      if (tabId != null) {
        summariseTab(tabId)
          .then(() => (ext.action ?? ext.browserAction).setBadgeText({ tabId, text: "✓" }))
          .catch(() => {});
      }
      return false;
  }
  return false;
});

if (TARGET === "chrome") {
  // Toolbar button and Alt+Shift+S open the side panel beside the article.
  ext.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
  ext.commands.onCommand.addListener((command: string, tab: any) => {
    if (command !== "open-collider" || !tab?.id) return;
    ext.sidePanel.open({ tabId: tab.id }).catch(() => {});
    // If the panel is already open, ask it to summarise the current tab.
    setTimeout(() => ext.runtime.sendMessage({ type: "panel-summarise", tabId: tab.id }).catch(() => {}), 300);
  });
} else {
  // Firefox for Android: show the overlay on the page.
  action.onClicked.addListener((tab: any) => {
    if (tab?.id) ext.tabs.sendMessage(tab.id, { type: "show-overlay" }).catch(() => {});
  });
}
