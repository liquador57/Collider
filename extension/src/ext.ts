// Firefox exposes `browser` (promise-based); Chromium/Brave expose `chrome` (promise-based in MV3).
declare const __TARGET__: "chrome" | "firefox";
export const TARGET: "chrome" | "firefox" = typeof __TARGET__ !== "undefined" ? __TARGET__ : "chrome";
export const ext: any = (globalThis as any).browser ?? (globalThis as any).chrome;
export const DEVICE = TARGET === "firefox" ? "tablet" : "laptop";

export interface ExtConfig {
  backendUrl: string;
  token: string;
  autoRun: boolean;
  obsidianUrl: string;
  obsidianKey: string;
  folder: string;
  /** Highlight the article's key passages on the page. */
  highlights: boolean;
}

export const DEFAULT_CONFIG: ExtConfig = {
  backendUrl: "",
  token: "",
  autoRun: false,
  obsidianUrl: "http://127.0.0.1:27123",
  obsidianKey: "",
  folder: "News",
  highlights: true,
};

export async function getConfig(): Promise<ExtConfig> {
  const got = await ext.storage.local.get("config");
  const cfg = { ...DEFAULT_CONFIG, ...(got?.config ?? {}) };
  if (TARGET === "firefox") cfg.autoRun = false; // tablet is manual only
  return cfg;
}

export async function setConfig(partial: Partial<ExtConfig>): Promise<ExtConfig> {
  const next = { ...(await getConfig()), ...partial };
  await ext.storage.local.set({ config: next });
  return next;
}

/** Messages between the panel/overlay, content script and background. */
export type Msg =
  | { type: "extract" }
  | { type: "show-overlay" }
  | { type: "summarise-tab"; tabId?: number; force?: boolean }
  | { type: "save"; tabId?: number }
  | { type: "sync-now" }
  | { type: "page-loaded" }
  | { type: "switch-state" }
  | { type: "cached-for-tab"; tabId?: number };
