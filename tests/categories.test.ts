import { describe, it, expect, vi } from "vitest";
import { categorise, LlmError } from "../supabase/functions/_shared/llm.ts";
import { cleanCategory } from "../supabase/functions/_shared/note.ts";
import { renderNote } from "../supabase/functions/_shared/note.ts";
import { CATEGORY_GUIDE } from "../supabase/functions/_shared/config.ts";
import { handle, type Deps } from "../supabase/functions/collider/handler.ts";
import { syncOnce, updateThoughtsInVault } from "../extension/src/sync.ts";
import type { NoteRecord } from "../supabase/functions/_shared/types.ts";

const gem = (text: string) => (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 })) as typeof fetch;

describe("cleanCategory", () => {
  it("makes a safe, tidy folder name", () => {
    expect(cleanCategory('  "conflict / security:"  ')).toBe("Conflict Security");
    expect(cleanCategory("**Technology**\nextra line")).toBe("Technology");
    expect(cleanCategory("x".repeat(80)).length).toBeLessThanOrEqual(40);
    expect(cleanCategory("  ")).toBe("");
  });
  it("reuses an existing category whatever the case", () => {
    expect(cleanCategory("politics", ["Politics", "Health"])).toBe("Politics");
  });
});

describe("categorise", () => {
  it("prefers existing categories and only creates a new one when none fits", () => {
    expect(CATEGORY_GUIDE).toMatch(/existing/i);
    expect(CATEGORY_GUIDE).toMatch(/new/i);
  });
  it("returns the model's choice, matched to an existing folder", async () => {
    const r = await categorise({ title: "T", summary_md: "S", categories: ["Politics"] }, { geminiKey: "g", groqKey: "" }, gem("POLITICS"));
    expect(r).toEqual({ category: "Politics", model: "gemini-3.5-flash-lite", is_new: false });
    const n = await categorise({ title: "T", summary_md: "S", categories: ["Politics"] }, { geminiKey: "g", groqKey: "" }, gem("Climate & Environment"));
    expect(n.is_new).toBe(true);
    expect(n.category).toBe("Climate & Environment");
  });
});

describe("POST /categorise", () => {
  const BASE = "https://p.supabase.co/functions/v1/collider/categorise";
  const req = (b: unknown) => new Request(BASE, { method: "POST", headers: { "x-collider-token": "secret", "content-type": "application/json" }, body: JSON.stringify(b) });
  const deps = (fn: any): Deps => ({ store: {} as any, token: "secret", extractJs: "", summariseFn: async () => { throw 0; }, categoriseFn: fn });
  it("passes title, summary and existing categories only", async () => {
    let seen: any;
    const res = await handle(req({ title: "T", summary_md: "S", categories: ["Politics", 5, "x".repeat(99)], text: "FULL" }), deps(async (i: any) => { seen = i; return { category: "Politics", model: "m", is_new: false }; }));
    expect(res.status).toBe(200);
    expect(seen).toEqual({ title: "T", summary_md: "S", categories: ["Politics"] });
  });
  it("rejects a missing summary and maps limits", async () => {
    expect((await handle(req({ title: "T" }), deps(async () => ({})))).status).toBe(400);
    const res = await handle(req({ title: "T", summary_md: "S" }), deps(async () => { throw new LlmError("Free limits reached", 429, true); }));
    expect(res.status).toBe(429);
  });
});

const note = (id: string): NoteRecord => ({
  id, url: `https://n.example/${id}`, url_hash: id, title: "Alpha", source: "N", author: "", published_at: "",
  summary_md: "S", context_used: "", model: "m", device: "laptop", saved_at: "2026-11-27T10:00:00Z", synced_to_obsidian_at: null,
});
function vault(files: Record<string, string> = {}) {
  const f = new Map(Object.entries(files));
  return {
    files: f,
    exists: async (p: string) => f.has(p),
    read: async (p: string) => f.get(p) ?? "",
    put: async (p: string, md: string) => { f.set(p, md); },
    list: async (folder: string) => {
      const pre = folder.replace(/\/?$/, "/");
      const out = new Set<string>();
      for (const k of f.keys()) if (k.startsWith(pre)) { const rest = k.slice(pre.length); out.add(rest.includes("/") ? rest.split("/")[0] + "/" : rest); }
      return [...out];
    },
  };
}

describe("sync into category folders", () => {
  const api = () => ({ listUnsynced: async () => [note("1")], markSynced: async () => ({ ok: true }) });
  it("asks with the existing folders and writes into the chosen one", async () => {
    const v = vault({ "News/Politics/old.md": "x", "News/Health/old.md": "x", "News/loose.md": "x" });
    const cat = vi.fn(async () => "Technology");
    expect(await syncOnce(api(), v, "News", cat)).toEqual({ written: 1, pending: 0 });
    expect(cat).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }), ["Health", "Politics"]);
    const md = v.files.get("News/Technology/2026-11-27 - Alpha.md")!;
    expect(md).toContain('category: "Technology"');
    expect(md).toContain("tags: [news, technology]");
  });
  it("falls back to the News folder if categorising fails", async () => {
    const v = vault();
    await syncOnce(api(), v, "News", async () => { throw new Error("limit"); });
    expect(v.files.has("News/2026-11-27 - Alpha.md")).toBe(true);
  });
  it("finds a note in a category folder when updating thoughts", async () => {
    const v = vault({ "News/Politics/a.md": "---\nurl_hash: 1\n---\n\nS\n\n[Read the original](u)\n" });
    expect(await updateThoughtsInVault(v, "News", "1", "Mine.")).toBe(true);
    expect(v.files.get("News/Politics/a.md")).toContain("## My thoughts\n\nMine.");
  });
});

describe("renderNote with a category", () => {
  it("adds category and a tag", () => {
    const md = renderNote(note("1"), "Conflict & Security");
    expect(md).toContain('category: "Conflict & Security"');
    expect(md).toContain("tags: [news, conflict-security]");
  });
});
