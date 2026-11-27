import { describe, it, expect } from "vitest";
import { parseHTML } from "linkedom";
import { extractArticle } from "../extension/src/extract.ts";

const para = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    `<p>Paragraph ${i}: The central bank raised interest rates by a quarter point on Tuesday, citing persistent inflation in services and housing, and signalled that more increases could follow.</p>`,
  ).join("");

function doc(body: string, head = "") {
  return parseHTML(`<!doctype html><html><head><title>Bank raises rates</title>${head}</head><body>${body}</body></html>`).document;
}

describe("extractArticle", () => {
  it("pulls title, text and site name from an article page", () => {
    const d = doc(
      `<nav>Home | World | Sport</nav><article><h1>Bank raises rates</h1>${para(8)}</article><footer>© Example</footer>`,
      `<meta property="og:site_name" content="Example News">`,
    );
    const a = extractArticle(d as unknown as Document, "https://news.example/rates");
    expect(a).not.toBeNull();
    expect(a!.title).toBe("Bank raises rates");
    expect(a!.source).toBe("Example News");
    expect(a!.text).toContain("Paragraph 7");
    expect(a!.text).not.toContain("<p>");
    expect(a!.url).toBe("https://news.example/rates");
  });

  it("returns null for a page that isn't an article", () => {
    const d = doc(`<nav>Home</nav><div><a href="/a">Link</a> <a href="/b">Link</a></div>`);
    expect(extractArticle(d as unknown as Document, "https://news.example/")).toBeNull();
  });

  it("falls back to the hostname when there's no site name", () => {
    const d = doc(`<article><h1>Bank raises rates</h1>${para(8)}</article>`);
    expect(extractArticle(d as unknown as Document, "https://www.news.example/x")!.source).toBe("news.example");
  });
});
