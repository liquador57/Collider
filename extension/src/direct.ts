// Just summaries mode: the browser asks Gemini directly with the reader's own key.
// It uses the same prompts and parsing as the backend (supabase/functions/_shared/llm.ts),
// so summaries, highlights, key terms, word lookups and questions come out the same.
// Nothing is saved: there is no backend, no token, no notes and no Obsidian.
import { ask, explain, LlmError, summarise, type LlmEnv } from "../../supabase/functions/_shared/llm.ts";
import { apiClient, nextPacificMidnight, type ApiClient } from "./api.ts";
import { setConfig, type ExtConfig } from "./ext.ts";

export const NO_SAVING = "Saving is off in Just summaries mode.";
const GEMINI_MODELS = "https://generativelanguage.googleapis.com/v1beta/models";

/** Turn Gemini's errors into messages a reader can act on. */
function friendly(e: unknown): Error {
  if (!(e instanceof LlmError)) return e as Error;
  if (e.limitReached) {
    const at = nextPacificMidnight().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return new Error(`Gemini's free limit is used up for today. It resets at ${at}.`);
  }
  if ([400, 401, 403].includes(e.status) && /api key|permission|unauthori[sz]ed/i.test(e.message)) {
    return new Error("Your Gemini key wasn't accepted. Check it in Collider's settings.");
  }
  if (/unreachable|timed out/i.test(e.message)) return new Error("Can't reach Gemini. Check your internet connection.");
  return new Error(e.message);
}

export function directClient(
  cfg: Pick<ExtConfig, "geminiKey" | "contextLocal">,
  saveContext: (text: string) => Promise<void>,
  fetchFn: typeof fetch = fetch.bind(globalThis),
): ApiClient {
  const env: LlmEnv = { geminiKey: cfg.geminiKey.trim(), groqKey: "" };
  async function run<T>(job: () => Promise<T>): Promise<T> {
    if (!env.geminiKey) throw new Error("Collider isn't set up yet: paste your Gemini key in its settings.");
    try { return await job(); } catch (e) { throw friendly(e); }
  }
  const off = async (): Promise<never> => { throw new Error(NO_SAVING); };
  return {
    summarise: (article) => run(() => summarise(article, cfg.contextLocal, env, fetchFn)),
    explain: (input) => run(() => explain(input, env, fetchFn)),
    ask: (input) => run(() => ask(input, env, fetchFn)),
    getSettings: async () => ({ context_paragraph: cfg.contextLocal }),
    putSettings: async (context_paragraph) => { await saveContext(context_paragraph); return { context_paragraph }; },
    categorise: off,
    save: off,
    listUnsynced: off,
    markSynced: off,
  };
}

/** The client for the current settings: Gemini directly (Just summaries) or the Collider backend. */
export function clientFor(cfg: ExtConfig, fetchFn?: typeof fetch): ApiClient {
  return cfg.mode === "simple"
    ? directClient(cfg, async (contextLocal) => { await setConfig({ contextLocal }); }, fetchFn)
    : apiClient(cfg, fetchFn);
}

/** Check a Gemini key without spending any of its free quota (it only lists the models). "" means it works. */
export async function checkGeminiKey(key: string, fetchFn: typeof fetch = fetch.bind(globalThis)): Promise<string> {
  if (!key.trim()) return "Paste your Gemini key first.";
  let res: Response;
  try {
    res = await fetchFn(`${GEMINI_MODELS}?pageSize=1`, { headers: { "x-goog-api-key": key.trim() }, signal: AbortSignal.timeout(10000) });
  } catch {
    return "Can't reach Gemini. Check your internet connection.";
  }
  if (res.ok) return "";
  if (res.status === 429) return "That key works, but its free limit is used up for today.";
  return "That key wasn't accepted. Copy it again from aistudio.google.com/apikey.";
}
