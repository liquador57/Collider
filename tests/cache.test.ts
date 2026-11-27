import { describe, it, expect } from "vitest";
import { summaryCache, type StorageArea } from "../extension/src/cache.ts";

function memArea(): StorageArea & { data: Record<string, any> } {
  const data: Record<string, any> = {};
  return {
    data,
    async get(key: string) { return key in data ? { [key]: data[key] } : {}; },
    async set(items: Record<string, any>) { Object.assign(data, items); },
    async remove(keys: string[]) { for (const k of keys) delete data[k]; },
  };
}

const entry = (summary: string) => ({
  article: { url: "u", title: "t", text: "x" },
  result: { summary_md: summary, model: "m", fell_back: false },
});

describe("summaryCache", () => {
  it("returns what was stored for the same URL, ignoring tracking params", async () => {
    const c = summaryCache(memArea());
    await c.put("https://n.example/a?utm_source=x", entry("S"));
    expect((await c.get("https://n.example/a"))?.result.summary_md).toBe("S");
  });

  it("returns null for an unknown URL", async () => {
    expect(await summaryCache(memArea()).get("https://n.example/z")).toBeNull();
  });

  it("drops the article text so it isn't kept in browser storage", async () => {
    const area = memArea();
    await summaryCache(area).put("https://n.example/a", entry("S"));
    const stored = Object.values(area.data).find((v: any) => v?.result) as any;
    expect(stored.article.text).toBe("");
  });

  it("keeps at most 200 entries, dropping the oldest", async () => {
    const area = memArea();
    const c = summaryCache(area, () => 0);
    for (let i = 0; i < 205; i++) await c.put(`https://n.example/${i}`, entry(String(i)));
    expect(await c.get("https://n.example/0")).toBeNull();
    expect((await c.get("https://n.example/204"))?.result.summary_md).toBe("204");
  });
});
