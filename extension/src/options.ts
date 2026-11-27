import { apiClient } from "./api.ts";
import { ext, getConfig, setConfig, TARGET } from "./ext.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (id: string, text: string, ok = true) => {
  const el = $(id); el.textContent = text; el.className = ok ? "ok" : "err";
};

async function load() {
  const cfg = await getConfig();
  $<HTMLInputElement>("backendUrl").value = cfg.backendUrl;
  $<HTMLInputElement>("token").value = cfg.token;
  $<HTMLInputElement>("autoRun").checked = cfg.autoRun;
  $<HTMLInputElement>("obsidianUrl").value = cfg.obsidianUrl;
  $<HTMLInputElement>("obsidianKey").value = cfg.obsidianKey;
  $<HTMLInputElement>("folder").value = cfg.folder;
  if (TARGET === "firefox") {
    document.querySelectorAll<HTMLElement>(".laptop-only").forEach((el) => (el.hidden = true));
  }
  if (cfg.backendUrl && cfg.token) loadContext();
}

async function loadContext() {
  try {
    const s = await apiClient(await getConfig()).getSettings();
    $<HTMLTextAreaElement>("context").value = s.context_paragraph;
    status("contextStatus", "Loaded from Collider.");
  } catch (e) {
    status("contextStatus", (e as Error).message, false);
  }
}

$("saveConnection").addEventListener("click", async () => {
  await setConfig({
    backendUrl: $<HTMLInputElement>("backendUrl").value.trim(),
    token: $<HTMLInputElement>("token").value.trim(),
    autoRun: $<HTMLInputElement>("autoRun").checked,
  });
  try {
    await apiClient(await getConfig()).getSettings();
    status("connectionStatus", "Connected ✓");
    loadContext();
  } catch (e) {
    status("connectionStatus", (e as Error).message, false);
  }
});

$("saveContext").addEventListener("click", async () => {
  try {
    await apiClient(await getConfig()).putSettings($<HTMLTextAreaElement>("context").value);
    status("contextStatus", "Saved. It applies on every device.");
  } catch (e) {
    status("contextStatus", (e as Error).message, false);
  }
});

$("saveObsidian").addEventListener("click", async () => {
  await setConfig({
    obsidianUrl: $<HTMLInputElement>("obsidianUrl").value.trim().replace(/\/+$/, ""),
    obsidianKey: $<HTMLInputElement>("obsidianKey").value.trim(),
    folder: $<HTMLInputElement>("folder").value.trim().replace(/^\/+|\/+$/g, "") || "News",
  });
  const r = await ext.runtime.sendMessage({ type: "sync-now" });
  if (r?.error) status("obsidianStatus", r.error, false);
  else status("obsidianStatus", `Synced. ${r?.written ?? 0} written, ${r?.pending ?? 0} waiting.`);
});

load();
