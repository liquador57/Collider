import type { Article, AskInput, AskResult, CategoriseResult, Device, ExplainInput, ExplainResult, NoteRecord, SummaryResult } from "../../supabase/functions/_shared/types.ts";

export interface BackendConfig {
  backendUrl: string;
  token: string;
}

/** The next midnight in America/Los_Angeles, when Gemini's daily quota resets. */
export function nextPacificMidnight(now: Date = new Date()): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const secondsIntoDay = +parts.hour * 3600 + +parts.minute * 60 + +parts.second;
  const candidate = new Date(now.getTime() + (86400 - secondsIntoDay) * 1000);
  candidate.setUTCMilliseconds(0);
  // A DST change today shifts midnight by an hour; nudge to the hour where LA reads 00:00.
  for (const shift of [0, -3600e3, 3600e3]) {
    const t = new Date(candidate.getTime() + shift);
    const h = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit" }).format(t);
    if (+h === 0) return t;
  }
  return candidate;
}

/** The note body saved to Obsidian: the summary, the article's key points, and its key terms as links. */
export function noteMarkdown(result: SummaryResult, thoughts = ""): string {
  const one = (s: string) => s.replace(/\s+/g, " ").trim();
  const parts = [result.summary_md.trim()];
  const points = (result.highlights ?? []).map((h) => `- ${one(h)}`);
  if (points.length) parts.push(`## Key points\n\n${points.join("\n")}`);
  // Key terms become [[links]]: in graph view, notes that mention the same person, place or topic connect.
  const terms = (result.terms ?? [])
    .map((t) => ({ name: one(t.term.replace(/[\[\]|#^:\\/]/g, " ")), note: one(t.note) }))
    .filter((t) => t.name)
    .map((t) => `- [[${t.name}]]: ${t.note}`);
  if (terms.length) parts.push(`## Key terms\n\n${terms.join("\n")}`);
  if (thoughts.trim()) parts.push(`## My thoughts\n\n${thoughts.trim()}`);
  return parts.join("\n\n");
}

const NOT_COLLIDER =
  "That address isn't Collider's backend. It should look like https://YOUR-PROJECT.supabase.co/functions/v1/collider";

export function apiClient(cfg: BackendConfig, fetchFn: typeof fetch = fetch.bind(globalThis)) {
  const base = cfg.backendUrl.replace(/\/+$/, "");

  async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    if (!base || !cfg.token) throw new Error("Collider isn't set up yet: add the backend URL and token in settings.");
    let res: Response;
    try {
      res = await fetchFn(base + path, {
        method,
        headers: { "x-collider-token": cfg.token, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error("Can't reach the Collider backend. Check your internet connection.");
    }
    let data: any = {};
    let isJson = true;
    try { data = await res.json(); } catch { isJson = false; }
    if (res.ok && !isJson) throw new Error(NOT_COLLIDER);
    if (res.ok) return data as T;
    // A paused Supabase project answers with an HTML/plain error page, not our JSON.
    if (!isJson && res.status >= 500) throw new Error("Backend paused — open the Supabase dashboard to resume");
    if (res.status === 429 && data.limitReached) {
      const at = nextPacificMidnight().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      throw new Error(`Free limits reached — resets at ${at}`);
    }
    if (res.status === 401) throw new Error("Wrong Collider token: check it in settings.");
    throw new Error(data.error || `Collider backend error ${res.status}`);
  }

  return {
    summarise: (article: Article, device: Device) =>
      call<SummaryResult>("/summarise", "POST", { ...article, device }),
    ask: (input: AskInput) => call<AskResult>("/ask", "POST", input),
    categorise: (title: string, summary_md: string, categories: string[]) =>
      call<CategoriseResult>("/categorise", "POST", { title, summary_md, categories }),
    explain: (input: ExplainInput) => call<ExplainResult>("/explain", "POST", input),
    save: (article: Article, result: SummaryResult, device: Device, thoughts = "") =>
      call<{ note: NoteRecord }>("/save", "POST", { ...article, device, summary_md: noteMarkdown(result, thoughts), model: result.model }),
    getSettings: async () => {
      const s = await call<{ context_paragraph: string }>("/settings");
      if (typeof s?.context_paragraph !== "string") throw new Error(NOT_COLLIDER);
      return s;
    },
    putSettings: (context_paragraph: string) => call<{ context_paragraph: string }>("/settings", "PUT", { context_paragraph }),
    listUnsynced: async () => (await call<{ notes: NoteRecord[] }>("/notes?unsynced=1")).notes,
    markSynced: (ids: string[]) => call<{ ok: true }>("/mark-synced", "POST", { ids }),
  };
}

export type ApiClient = ReturnType<typeof apiClient>;
