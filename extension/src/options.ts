import { apiClient } from "./api.ts";
import { ext, getConfig, setConfig, TARGET } from "./ext.ts";
import { checkLocal } from "./local.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (id: string, text: string, ok = true) => {
  const el = $(id); el.textContent = text;
  el.className = ""; void el.offsetWidth; // restart the fade so each new message eases in
  el.className = ok ? "ok" : "err";
};

async function load() {
  const cfg = await getConfig();
  $<HTMLInputElement>("backendUrl").value = cfg.backendUrl;
  $<HTMLInputElement>("token").value = cfg.token;
  $<HTMLInputElement>("autoRun").checked = cfg.autoRun;
  $<HTMLInputElement>("obsidianUrl").value = cfg.obsidianUrl;
  $<HTMLInputElement>("obsidianKey").value = cfg.obsidianKey;
  $<HTMLInputElement>("folder").value = cfg.folder;
  $<HTMLInputElement>(cfg.summariser === "local" ? "useLocal" : "useGemini").checked = true;
  $<HTMLInputElement>("localUrl").value = cfg.localUrl;
  if (TARGET === "firefox") {
    document.querySelectorAll<HTMLElement>(".laptop-only").forEach((el) => (el.hidden = true));
  } else {
    showSwitch();
    setInterval(showSwitch, 3000);
  }
  if (cfg.backendUrl && cfg.token) loadContext();
}

/** Auto-summary can only be changed while the desktop switch has Collider on. */
async function showSwitch() {
  const r = await ext.runtime.sendMessage({ type: "switch-state" }).catch(() => ({ on: false }));
  const on = !!r?.on;
  $<HTMLInputElement>("autoRun").disabled = !on;
  $("switchState").textContent = on
    ? "Collider is ON (from your desktop shortcut)."
    : "Collider is OFF. Double-click Collider on your desktop to turn it on, then you can change auto-summary.";
}

$<HTMLInputElement>("autoRun").addEventListener("change", async (e) => {
  await setConfig({ autoRun: (e.target as HTMLInputElement).checked });
});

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

$("saveSummariser").addEventListener("click", async () => {
  const summariser = $<HTMLInputElement>("useLocal").checked ? "local" : "gemini";
  const localUrl = $<HTMLInputElement>("localUrl").value.trim().replace(/\/+$/, "") || "http://127.0.0.1:1234";
  await setConfig({ summariser, localUrl });
  if (summariser === "gemini") return status("summariserStatus", "Saved. Summaries use Gemini.");
  const problem = await checkLocal(localUrl);
  status("summariserStatus", problem ? `Saved, but ${problem}` : "Saved. LM Studio is ready with Qwen ✓", !problem);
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
