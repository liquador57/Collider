import { describe, it, expect } from "vitest";
import { syncOnce } from "../extension/src/sync.ts";
import { obsidianClient } from "../extension/src/obsidian.ts";
import type { NoteRecord } from "../supabase/functions/_shared/types.ts";

const note = (id: string, title: string): NoteRecord => ({
  id, url: `https://n.example/${id}`, url_hash: id, title, source: "N", author: "", published_at: "",
  summary_md: "S", context_used: "", model: "m", device: "iphone",
  saved_at: "2026-11-27T10:00:00Z", synced_to_obsidian_at: null,
});

function fakeApi(notes: NoteRecord[]) {
  const marked: string[][] = [];
  return { marked, listUnsynced: async () => notes, markSynced: async (ids: string[]) => { marked.push(ids); return { ok: true as const }; } };
}

function fakeVault(existing: string[] = [], failOn: string[] = [], contents: Record<string, string> = {}) {
  const files = new Map(existing.map((p) => [p, contents[p] ?? "old"]));
  return {
    files,
    exists: async (p: string) => files.has(p),
    read: async (p: string) => files.get(p) ?? "",
    put: async (p: string, md: string) => {
      if (failOn.some((f) => p.includes(f))) throw new Error("disk full");
      if (files.has(p)) throw new Error("would overwrite " + p);
      files.set(p, md);
    },
  };
}

describe("syncOnce", () => {
  it("writes each unsynced note and marks them synced", async () => {
    const api = fakeApi([note("1", "Alpha"), note("2", "Beta")]);
    const vault = fakeVault();
    expect(await syncOnce(api, vault, "News")).toEqual({ written: 2, pending: 0 });
    expect([...vault.files.keys()]).toEqual(["News/2026-11-27 - Alpha.md", "News/2026-11-27 - Beta.md"]);
    expect(api.marked).toEqual([["1"], ["2"]]);
  });

  it("marks each note right after writing it, so a later failure can't cause a duplicate", async () => {
    const api = fakeApi([note("1", "Alpha"), note("2", "Beta")]);
    await syncOnce(api, fakeVault([], ["Beta"]), "News");
    expect(api.marked).toEqual([["1"]]);
  });

  it("recognises a note already in the vault (same url_hash) and just marks it synced", async () => {
    const path = "News/2026-11-27 - Alpha.md";
    const api = fakeApi([note("1", "Alpha")]);
    const vault = fakeVault([path], [], { [path]: "---\nurl_hash: 1\n---\n# Alpha" });
    expect(await syncOnce(api, vault, "News")).toEqual({ written: 1, pending: 0 });
    expect(vault.files.has("News/2026-11-27 - Alpha (2).md")).toBe(false);
    expect(api.marked).toEqual([["1"]]);
  });

  it("only marks the notes that were written when one fails", async () => {
    const api = fakeApi([note("1", "Alpha"), note("2", "Beta")]);
    const r = await syncOnce(api, fakeVault([], ["Beta"]), "News");
    expect(r).toMatchObject({ written: 1, pending: 1 });
    expect(r.error).toContain("disk full");
    expect(api.marked).toEqual([["1"]]);
  });

  it("never overwrites an existing vault file", async () => {
    const api = fakeApi([note("1", "Alpha")]);
    const vault = fakeVault(["News/2026-11-27 - Alpha.md"]);
    await syncOnce(api, vault, "News");
    expect(vault.files.get("News/2026-11-27 - Alpha.md")).toBe("old");
    expect(vault.files.has("News/2026-11-27 - Alpha (2).md")).toBe(true);
  });

  it("marks nothing when Obsidian can't be reached", async () => {
    const api = fakeApi([note("1", "Alpha")]);
    const vault = { exists: async () => { throw new Error("Obsidian isn't running"); }, put: async () => {}, read: async () => "" };
    const r = await syncOnce(api, vault, "News");
    expect(r).toMatchObject({ written: 0, pending: 1 });
    expect(r.error).toMatch(/Obsidian/);
    expect(api.marked).toEqual([]);
  });

  it("does nothing when there's nothing to sync", async () => {
    const api = fakeApi([]);
    expect(await syncOnce(api, fakeVault(), "News")).toEqual({ written: 0, pending: 0 });
    expect(api.marked).toEqual([]);
  });
});

describe("obsidianClient", () => {
  it("PUTs markdown to the encoded vault path with the API key", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fn = (async (u: RequestInfo | URL, init: RequestInit = {}) => {
      calls.push({ url: String(u), init });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    await obsidianClient("http://127.0.0.1:27123", "key", fn).put("News/2026-11-27 - A b.md", "# hi");
    expect(calls[0].url).toBe("http://127.0.0.1:27123/vault/News/2026-11-27%20-%20A%20b.md");
    expect(calls[0].init.method).toBe("PUT");
    const h = new Headers(calls[0].init.headers);
    expect(h.get("authorization")).toBe("Bearer key");
    expect(h.get("content-type")).toBe("text/markdown");
  });

  it("reports a 404 as not existing", async () => {
    const fn = (async () => new Response("{}", { status: 404 })) as typeof fetch;
    expect(await obsidianClient("http://127.0.0.1:27123", "key", fn).exists("News/x.md")).toBe(false);
  });

  it("explains when Obsidian isn't running", async () => {
    const fn = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
    await expect(obsidianClient("http://127.0.0.1:27123", "key", fn).exists("News/x.md")).rejects.toThrow(/Obsidian/);
  });

  it("explains a wrong API key", async () => {
    const fn = (async () => new Response("{}", { status: 401 })) as typeof fetch;
    await expect(obsidianClient("http://127.0.0.1:27123", "bad", fn).exists("News/x.md")).rejects.toThrow(/API key/);
  });
});
