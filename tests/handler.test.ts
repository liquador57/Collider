import { describe, it, expect, beforeEach } from "vitest";
import { handle, type Deps } from "../supabase/functions/collider/handler.ts";
import type { Store } from "../supabase/functions/collider/store.ts";
import type { NoteRecord } from "../supabase/functions/_shared/types.ts";
import { LlmError } from "../supabase/functions/_shared/llm.ts";

function memoryStore(): Store & { notes: NoteRecord[]; context: string } {
  let id = 0;
  const s = {
    notes: [] as NoteRecord[],
    context: "Be brief.",
    async getSettings() { return { context_paragraph: s.context }; },
    async putSettings(ctx: string) { s.context = ctx; },
    async findByHash(h: string) { return s.notes.find((n) => n.url_hash === h) ?? null; },
    async insertNote(n: NoteRecord) { const row = { ...n, id: `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}` }; s.notes.push(row); return row; },
    async updateNote(nid: string, patch: Partial<NoteRecord>) {
      const n = s.notes.find((x) => x.id === nid)!; Object.assign(n, patch); return n;
    },
    async listUnsynced() { return s.notes.filter((n) => !n.synced_to_obsidian_at); },
    async markSynced(ids: string[]) {
      for (const n of s.notes) if (ids.includes(n.id!)) n.synced_to_obsidian_at = "2026-11-27T12:00:00Z";
    },
    async ping() {},
  };
  return s;
}

const BASE = "https://p.supabase.co/functions/v1/collider";
const req = (path: string, init: RequestInit & { token?: string | null } = {}) => {
  const headers = new Headers(init.headers);
  if (init.token !== null) headers.set("x-collider-token", init.token ?? "secret");
  if (init.body) headers.set("content-type", "application/json");
  return new Request(BASE + path, { ...init, headers });
};

let store: ReturnType<typeof memoryStore>;
let seenContext = "";
let deps: Deps;
beforeEach(() => {
  store = memoryStore();
  deps = {
    store,
    token: "secret",
    extractJs: "/*extract*/",
    summariseFn: async (_a, ctx) => { seenContext = ctx; return { summary_md: "Sum.", model: "m", fell_back: false }; },
    now: () => "2026-11-27T10:00:00Z",
  };
});

const article = { url: "https://n.example/a?utm_source=x", title: "T", text: "Body.", source: "N", device: "laptop" };

describe("collider handler", () => {
  it("rejects a missing or wrong token", async () => {
    expect((await handle(req("/summarise", { method: "POST", body: "{}", token: null }), deps)).status).toBe(401);
    expect((await handle(req("/summarise", { method: "POST", body: "{}", token: "nope" }), deps)).status).toBe(401);
  });

  it("serves /extract.js without a token", async () => {
    const res = await handle(req("/extract.js", { token: null }), deps);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("/*extract*/");
  });

  it("answers CORS preflight", async () => {
    const res = await handle(req("/summarise", { method: "OPTIONS", token: null }), deps);
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-headers")).toContain("x-collider-token");
  });

  it("summarises with the stored context paragraph", async () => {
    const res = await handle(req("/summarise", { method: "POST", body: JSON.stringify(article) }), deps);
    expect(await res.json()).toEqual({ summary_md: "Sum.", model: "m", fell_back: false });
    expect(seenContext).toBe("Be brief.");
  });

  it("rejects summarise without article text", async () => {
    const res = await handle(req("/summarise", { method: "POST", body: JSON.stringify({ url: "https://a.b" }) }), deps);
    expect(res.status).toBe(400);
  });

  it("maps a limit-reached error to 429 with limitReached", async () => {
    deps.summariseFn = async () => { throw new LlmError("Free limits reached", 429, true); };
    const res = await handle(req("/summarise", { method: "POST", body: JSON.stringify(article) }), deps);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ limitReached: true });
  });

  it("reports a provider's rejected key as a 502, so it isn't mistaken for a wrong Collider token", async () => {
    deps.summariseFn = async () => { throw new LlmError("Groq error 401: Invalid API Key", 401); };
    const res = await handle(req("/summarise", { method: "POST", body: JSON.stringify(article) }), deps);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("Groq error 401");
  });

  const savePayload =(summary: string, device = "laptop") => JSON.stringify({
    ...article, device, summary_md: summary, model: "m",
  });

  it("saving the same URL twice keeps one note and updates the unsynced summary", async () => {
    await handle(req("/save", { method: "POST", body: savePayload("First") }), deps);
    const res = await handle(req("/save", { method: "POST", body: savePayload("Second", "iphone") }), deps);
    expect(store.notes).toHaveLength(1);
    expect(store.notes[0].summary_md).toBe("Second");
    expect(store.notes[0].context_used).toBe("Be brief.");
    expect((await res.json()).note.summary_md).toBe("Second");
  });

  it("saves without the article text (it isn't stored anyway)", async () => {
    const body = JSON.stringify({ ...article, text: "", summary_md: "S", model: "m", device: "tablet" });
    const res = await handle(req("/save", { method: "POST", body }), deps);
    expect(res.status).toBe(200);
    expect(store.notes[0]).not.toHaveProperty("text");
    expect(store.notes[0].device).toBe("tablet");
  });

  it("does not change a note that has already synced", async () => {
    await handle(req("/save", { method: "POST", body: savePayload("First") }), deps);
    await store.markSynced([store.notes[0].id!]);
    const res = await handle(req("/save", { method: "POST", body: savePayload("Second") }), deps);
    expect(store.notes[0].summary_md).toBe("First");
    expect((await res.json()).note.summary_md).toBe("First");
  });

  it("lists unsynced notes and marks them synced", async () => {
    await handle(req("/save", { method: "POST", body: savePayload("A") }), deps);
    const list = await (await handle(req("/notes?unsynced=1"), deps)).json();
    expect(list.notes).toHaveLength(1);
    await handle(req("/mark-synced", { method: "POST", body: JSON.stringify({ ids: [list.notes[0].id] }) }), deps);
    expect((await (await handle(req("/notes?unsynced=1"), deps)).json()).notes).toHaveLength(0);
  });

  it("reads and writes the context paragraph", async () => {
    await handle(req("/settings", { method: "PUT", body: JSON.stringify({ context_paragraph: "Five bullets." }) }), deps);
    const res = await handle(req("/settings"), deps);
    expect(await res.json()).toEqual({ context_paragraph: "Five bullets." });
  });

  it("answers ping", async () => {
    expect(await (await handle(req("/ping"), deps)).json()).toEqual({ ok: true });
  });

  it("returns 404 for unknown routes", async () => {
    expect((await handle(req("/nope"), deps)).status).toBe(404);
  });
  it("handles two devices saving the same article at the same moment", async () => {
    // The other request inserts first, so our insert hits the unique url_hash constraint.
    const realInsert = store.insertNote.bind(store);
    let raced = false;
    store.insertNote = async (n) => {
      if (!raced) { raced = true; await realInsert({ ...n, summary_md: "other device" }); throw new Error("Database error 409: duplicate key"); }
      return realInsert(n);
    };
    const res = await handle(req("/save", { method: "POST", body: JSON.stringify({ ...article, summary_md: "mine" }) }), deps);
    expect(res.status).toBe(200);
    expect((await res.json()).note.summary_md).toBe("mine");
    expect(store.notes).toHaveLength(1);
  });

  it("rejects note ids that aren't ids instead of failing with a database error", async () => {
    let called = false;
    store.markSynced = async () => { called = true; };
    const res = await handle(req("/mark-synced", { method: "POST", body: JSON.stringify({ ids: ["not-a-uuid"] }) }), deps);
    expect(res.status).toBe(400);
    expect(called).toBe(false);
  });
});
