import { apiClient } from "./api.ts";
import { checkGeminiKey, clientFor } from "./direct.ts";
import { ext, getConfig, setConfig, TARGET, type ExtConfig } from "./ext.ts";
import { checkLocal } from "./local.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (id: string, text: string, ok = true) => {
  const el = $(id); el.textContent = text;
  el.className = ""; void el.offsetWidth; // restart the fade so each new message eases in
  el.className = ok ? "ok" : "err";
};

/** Show only the sections that apply: laptop vs tablet, and Just summaries vs full mode. */
function showSections(mode: ExtConfig["mode"]) {
  document.querySelectorAll<HTMLElement>(".laptop-only, .full-only, .simple-only").forEach((el) => {
    el.hidden = (TARGET === "firefox" && el.classList.contains("laptop-only"))
      || (mode === "simple" && el.classList.contains("full-only"))
      || (mode === "full" && el.classList.contains("simple-only"));
  });
  $("contextHint").textContent = mode === "simple"
    ? "Saved in this browser only. Keep personal details out of it: on Gemini's free tier, Google may read what's sent."
    : "This applies on every device. Keep personal details out of it: on Gemini's free tier, Google may read what's sent.";
}

async function load() {
  const cfg = await getConfig();
  $<HTMLInputElement>(cfg.mode === "simple" ? "modeSimple" : "modeFull").checked = true;
  $<HTMLInputElement>("geminiKey").value = cfg.geminiKey;
  $<HTMLInputElement>("backendUrl").value = cfg.backendUrl;
  $<HTMLInputElement>("token").value = cfg.token;
  $<HTMLInputElement>("autoRun").checked = cfg.autoRun;
  $<HTMLInputElement>("obsidianUrl").value = cfg.obsidianUrl;
  $<HTMLInputElement>("obsidianKey").value = cfg.obsidianKey;
  $<HTMLInputElement>("folder").value = cfg.folder;
  $<HTMLInputElement>(cfg.summariser === "local" ? "useLocal" : "useGemini").checked = true;
  $<HTMLInputElement>("localUrl").value = cfg.localUrl;
  showSections(cfg.mode);
  if (TARGET !== "firefox") {
    showSwitch();
    setInterval(showSwitch, 3000);
  }
  loadContext();
}

/** Auto-summary can only be changed while Collider is on (always, in Just summaries mode). */
async function showSwitch() {
  const cfg = await getConfig();
  const r = await ext.runtime.sendMessage({ type: "switch-state" }).catch(() => ({ on: false }));
  const on = !!r?.on;
  $<HTMLInputElement>("autoRun").disabled = !on;
  $("switchState").textContent = cfg.mode === "simple"
    ? "Collider is on. To pause it, turn it off in your browser's extensions page."
    : on
      ? "Collider is ON (from your desktop shortcut)."
      : "Collider is OFF. Double-click Collider on your desktop to turn it on, then you can change auto-summary.";
}

document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((radio) =>
  radio.addEventListener("change", async () => {
    const mode = $<HTMLInputElement>("modeSimple").checked ? "simple" : "full";
    await setConfig({ mode });
    showSections(mode);
    showSwitch();
    loadContext();
  }));

$<HTMLInputElement>("autoRun").addEventListener("change", async (e) => {
  await setConfig({ autoRun: (e.target as HTMLInputElement).checked });
});

async function loadContext() {
  const cfg = await getConfig();
  if (cfg.mode === "full" && !(cfg.backendUrl && cfg.token)) return;
  try {
    const s = await clientFor(cfg).getSettings();
    $<HTMLTextAreaElement>("context").value = s.context_paragraph;
    if (cfg.mode === "full") status("contextStatus", "Loaded from Collider.");
  } catch (e) {
    status("contextStatus", (e as Error).message, false);
  }
}

$("saveKey").addEventListener("click", async () => {
  const geminiKey = $<HTMLInputElement>("geminiKey").value.trim();
  await setConfig({ geminiKey });
  status("keyStatus", "Checking…");
  const problem = await checkGeminiKey(geminiKey);
  status("keyStatus", problem || "Saved. Your key works ✓", !problem);
});

$("saveConnection").addEventListener("click", async () => {
  await setConfig({
    backendUrl: $<HTMLInputElement>("backendUrl").value.trim(),
    token: $<HTMLInputElement>("token").value.trim(),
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
    const cfg = await getConfig();
    await clientFor(cfg).putSettings($<HTMLTextAreaElement>("context").value);
    status("contextStatus", cfg.mode === "simple" ? "Saved." : "Saved. It applies on every device.");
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
