import { LlmError } from "../_shared/llm.ts";
import { urlHash } from "../_shared/note.ts";
import type { Article, AskInput, AskResult, CategoriseInput, CategoriseResult, Device, ExplainInput, ExplainResult, NoteRecord, SummaryResult } from "../_shared/types.ts";
import type { Store } from "./store.ts";

export interface Deps {
  store: Store;
  token: string;
  extractJs: string;
  summariseFn: (article: Article, context: string) => Promise<SummaryResult>;
  explainFn?: (input: ExplainInput) => Promise<ExplainResult>;
  askFn?: (input: AskInput) => Promise<AskResult>;
  categoriseFn?: (input: CategoriseInput) => Promise<CategoriseResult>;
  now?: () => string;
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
  "access-control-allow-headers": "content-type, x-collider-token",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEVICES: Device[] = ["laptop", "iphone", "tablet"];

function readArticle(b: any, needText = true): Article | null {
  if (!b || typeof b.url !== "string") return null;
  if (needText && (typeof b.text !== "string" || !b.text.trim())) return null;
  try { new URL(b.url); } catch { return null; }
  return {
    url: b.url,
    title: String(b.title ?? "").trim() || "Untitled",
    text: typeof b.text === "string" ? b.text : "",
    source: b.source ? String(b.source) : "",
    author: b.author ? String(b.author) : "",
    published_at: b.published_at ? String(b.published_at) : "",
  };
}

/** Constant-time-ish comparison so the token can't be guessed by timing. */
function sameToken(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^.*\/collider/, "") || "/";
  const now = deps.now ?? (() => new Date().toISOString());

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  if (route === "/extract.js" && req.method === "GET") {
    return new Response(deps.extractJs, { status: 200, headers: { ...CORS, "content-type": "text/javascript" } });
  }

  if (!sameToken(req.headers.get("x-collider-token") ?? "", deps.token)) {
    return json(401, { error: "Wrong or missing Collider token" });
  }

  const body = async () => { try { return await req.json(); } catch { return null; } };

  try {
    if (route === "/summarise" && req.method === "POST") {
      const article = readArticle(await body());
      if (!article) return json(400, { error: "Couldn't find an article here" });
      const { context_paragraph } = await deps.store.getSettings();
      return json(200, await deps.summariseFn(article, context_paragraph));
    }

    if (route === "/explain" && req.method === "POST" && deps.explainFn) {
      const b = await body();
      const term = typeof b?.term === "string" ? b.term.replace(/\s+/g, " ").trim() : "";
      let okUrl = typeof b?.url === "string";
      try { if (okUrl) new URL(b.url); } catch { okUrl = false; }
      if (!term || term.length > 120 || !okUrl) return json(400, { error: "Pick a word or short phrase to explain" });
      // Only these four fields reach the model: never the article text.
      const input: ExplainInput = {
        term,
        sentence: typeof b.sentence === "string" ? b.sentence.replace(/\s+/g, " ").trim().slice(0, 400) : "",
        title: typeof b.title === "string" ? b.title.trim().slice(0, 300) : "",
        url: b.url,
      };
      return json(200, await deps.explainFn(input));
    }

    if (route === "/ask" && req.method === "POST" && deps.askFn) {
      const b = await body();
      const question = typeof b?.question === "string" ? b.question.replace(/\s+/g, " ").trim() : "";
      let okUrl = typeof b?.url === "string";
      try { if (okUrl) new URL(b.url); } catch { okUrl = false; }
      if (!question || question.length > 500 || !okUrl) return json(400, { error: "Ask a question about this article" });
      if (typeof b.text !== "string" || !b.text.trim()) return json(400, { error: "Couldn't find an article here" });
      const input: AskInput = { question, title: typeof b.title === "string" ? b.title.slice(0, 300) : "", url: b.url, text: b.text };
      return json(200, await deps.askFn(input));
    }

    if (route === "/categorise" && req.method === "POST" && deps.categoriseFn) {
      const b = await body();
      if (typeof b?.summary_md !== "string" || !b.summary_md.trim()) return json(400, { error: "Nothing to categorise" });
      const input: CategoriseInput = {
        title: typeof b.title === "string" ? b.title.slice(0, 300) : "",
        summary_md: b.summary_md.slice(0, 4000),
        categories: (Array.isArray(b.categories) ? b.categories : [])
          .filter((c: unknown) => typeof c === "string" && c.trim() && c.length <= 60).slice(0, 100),
      };
      return json(200, await deps.categoriseFn(input));
    }

    if (route === "/save" && req.method === "POST") {
      const b = await body();
      const article = readArticle(b, false);
      if (!article || typeof b.summary_md !== "string" || !b.summary_md.trim()) {
        return json(400, { error: "Nothing to save" });
      }
      const hash = await urlHash(article.url);
      // Two independent database reads: run them together instead of one after the other.
      const [existing, { context_paragraph }] = await Promise.all([
        deps.store.findByHash(hash),
        deps.store.getSettings(),
      ]);
      if (existing?.synced_to_obsidian_at) return json(200, { note: existing });
      const fields = {
        summary_md: b.summary_md,
        model: String(b.model ?? ""),
        context_used: context_paragraph,
        title: article.title,
        saved_at: now(),
      };
      if (existing) return json(200, { note: await deps.store.updateNote(existing.id!, fields) });
      const note: NoteRecord = {
        ...fields,
        url: article.url,
        url_hash: hash,
        source: article.source ?? "",
        author: article.author ?? "",
        published_at: article.published_at ?? "",
        device: DEVICES.includes(b.device) ? b.device : "laptop",
        synced_to_obsidian_at: null,
      };
      try {
        return json(200, { note: await deps.store.insertNote(note) });
      } catch (e) {
        // Another device saved the same article a moment earlier (unique url_hash): update that note instead.
        const raced = await deps.store.findByHash(hash);
        if (!raced) throw e;
        if (raced.synced_to_obsidian_at) return json(200, { note: raced });
        return json(200, { note: await deps.store.updateNote(raced.id!, fields) });
      }
    }

    if (route === "/notes" && req.method === "GET") {
      return json(200, { notes: await deps.store.listUnsynced() });
    }

    if (route === "/mark-synced" && req.method === "POST") {
      const b = await body();
      const ids = Array.isArray(b?.ids) ? b.ids.map(String) : [];
      if (!ids.every((id: string) => UUID.test(id))) return json(400, { error: "Those aren't note ids" });
      await deps.store.markSynced(ids);
      return json(200, { ok: true });
    }

    if (route === "/settings") {
      if (req.method === "GET") return json(200, await deps.store.getSettings());
      if (req.method === "PUT") {
        const b = await body();
        if (typeof b?.context_paragraph !== "string") return json(400, { error: "context_paragraph must be text" });
        await deps.store.putSettings(b.context_paragraph);
        return json(200, { context_paragraph: b.context_paragraph });
      }
    }

    if (route === "/ping" && req.method === "GET") {
      await deps.store.ping();
      return json(200, { ok: true });
    }

    return json(404, { error: "Not found" });
  } catch (e) {
    if (e instanceof LlmError) {
      // Pass through client errors like 400, but never a provider's 401/403: the extension
      // would read that as a wrong Collider token. Those become 502 with the provider's message.
      const status = e.limitReached ? 429 : [400, 404, 413, 422].includes(e.status) ? e.status : 502;
      return json(status, {
        error: e.message,
        limitReached: e.limitReached,
      });
    }
    return json(500, { error: (e as Error).message });
  }
}
