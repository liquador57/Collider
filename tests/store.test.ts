import { describe, it, expect } from "vitest";
import { restStore } from "../supabase/functions/collider/store.ts";

function recorder(response: unknown = []) {
  const calls: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? "GET", headers: init?.headers as any, body: init?.body as string });
    return new Response(JSON.stringify(response), { status: 200 });
  }) as typeof fetch;
  return { fn, calls };
}

describe("restStore (PostgREST)", () => {
  it("sends the service key and queries unsynced notes oldest first", async () => {
    const r = recorder([]);
    await restStore("https://p.supabase.co", "svc", r.fn).listUnsynced();
    expect(r.calls[0].url).toBe("https://p.supabase.co/rest/v1/notes?synced_to_obsidian_at=is.null&order=saved_at.asc&limit=100");
    expect(r.calls[0].headers.apikey).toBe("svc");
    expect(r.calls[0].headers.authorization).toBe("Bearer svc");
  });

  it("marks several ids synced in one PATCH", async () => {
    const r = recorder(null);
    await restStore("https://p.supabase.co", "svc", r.fn).markSynced(["a1", "b2"]);
    expect(r.calls[0].method).toBe("PATCH");
    expect(decodeURIComponent(r.calls[0].url)).toBe('https://p.supabase.co/rest/v1/notes?id=in.("a1","b2")');
    expect(JSON.parse(r.calls[0].body!)).toHaveProperty("synced_to_obsidian_at");
  });

  it("does nothing when there are no ids", async () => {
    const r = recorder(null);
    await restStore("https://p.supabase.co", "svc", r.fn).markSynced([]);
    expect(r.calls).toHaveLength(0);
  });

  it("upserts the single settings row", async () => {
    const r = recorder(null);
    await restStore("https://p.supabase.co", "svc", r.fn).putSettings("Five bullets.");
    expect(r.calls[0].url).toContain("/settings?on_conflict=id");
    expect(r.calls[0].headers.prefer).toContain("merge-duplicates");
    expect(JSON.parse(r.calls[0].body!)).toMatchObject({ id: 1, context_paragraph: "Five bullets." });
  });

  it("throws a readable error when the database fails", async () => {
    const fn = (async () => new Response("paused", { status: 503 })) as typeof fetch;
    await expect(restStore("https://p.supabase.co", "svc", fn).ping()).rejects.toThrow(/Database error 503/);
  });
});
