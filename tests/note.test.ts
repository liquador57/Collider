import { describe, it, expect } from "vitest";
import { normaliseUrl, urlHash, noteFilename, renderNote } from "../supabase/functions/_shared/note.ts";
import type { NoteRecord } from "../supabase/functions/_shared/types.ts";

describe("normaliseUrl / urlHash", () => {
  it("drops tracking params and fragments", () => {
    expect(normaliseUrl("https://x.com/a?utm_source=t&id=2#top")).toBe("https://x.com/a?id=2");
    expect(normaliseUrl("https://x.com/a?fbclid=1&gclid=2")).toBe("https://x.com/a");
  });

  it("gives the same hash for tracked and clean URLs", async () => {
    const a = await urlHash("https://x.com/a?utm_source=t&id=2#top");
    const b = await urlHash("https://x.com/a?id=2");
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("noteFilename", () => {
  it("strips characters Windows can't use", async () => {
    expect(await noteFilename('Fed: rates / "cuts"?', "2026-11-27T10:00:00Z", () => false)).toBe(
      "2026-11-27 - Fed rates cuts.md",
    );
  });

  it("limits long titles to 120 characters", async () => {
    const name = await noteFilename("a".repeat(200), "2026-11-27T10:00:00Z", () => false);
    expect(name).toBe("2026-11-27 - " + "a".repeat(120) + ".md");
  });

  it("never cuts an emoji in half or keeps control characters", async () => {
    const name = await noteFilename("a".repeat(119) + "😀b\u0007", "2026-11-27T10:00:00Z", () => false);
    expect(name).toBe("2026-11-27 - " + "a".repeat(119) + "😀.md");
    expect(() => encodeURIComponent(name)).not.toThrow();
  });

  it("adds (2) when the name is taken", async () => {
    const taken = new Set(["2026-11-27 - Hello.md"]);
    expect(await noteFilename("Hello", "2026-11-27T10:00:00Z", (n) => taken.has(n))).toBe("2026-11-27 - Hello (2).md");
  });

  it("falls back to 'Untitled' for an empty title", async () => {
    expect(await noteFilename("???", "2026-11-27T10:00:00Z", () => false)).toBe("2026-11-27 - Untitled.md");
  });
});

describe("renderNote", () => {
  const note: NoteRecord = {
    url: "https://x.com/a",
    url_hash: "h",
    title: 'He said "hi"',
    source: "X News",
    author: "",
    published_at: "",
    summary_md: "**Takeaway.** Something happened.",
    context_used: "Be brief.\nFocus on markets.",
    model: "gemini-2.5-flash-lite",
    device: "laptop",
    saved_at: "2026-11-27T10:00:00Z",
    synced_to_obsidian_at: null,
  };

  it("matches the spec note format with summary and link only", () => {
    const md = renderNote(note);
    expect(md.startsWith('---\ntitle: "He said \\"hi\\""\n')).toBe(true);
    expect(md).toContain("url: https://x.com/a\n");
    expect(md).toContain("url_hash: h\n");
    expect(md).toContain("tags: [news]\n---\n");
    expect(md).toContain("# He said \"hi\"\n\n**Takeaway.** Something happened.\n");
    expect(md).toContain("[Read the original](https://x.com/a)");
    expect(md).toContain("> [!note]- Context used\n> Be brief.\n> Focus on markets.");
  });
});
