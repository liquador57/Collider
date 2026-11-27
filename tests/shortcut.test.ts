import { describe, it, expect } from "vitest";
import { parseHTML } from "linkedom";
import { run } from "../shortcut/extract.src.js";

const body = Array.from({ length: 8 }, (_, i) =>
  `<p>Paragraph ${i}: Ministers agreed a new budget on Monday after weeks of talks, with extra money for schools, hospitals and public transport across the country.</p>`,
).join("");

describe("iPhone Shortcut extractor", () => {
  it("returns the article as JSON through completion()", () => {
    const { document } = parseHTML(
      `<!doctype html><html><head><title>Budget agreed</title><meta property="og:site_name" content="The Daily"></head><body><article><h1>Budget agreed</h1>${body}</article></body></html>`,
    );
    let out = "";
    run(document, "https://daily.example/budget", (s: string) => { out = s; });
    const parsed = JSON.parse(out);
    expect(parsed).toMatchObject({ url: "https://daily.example/budget", title: "Budget agreed", source: "The Daily" });
    expect(parsed.text).toContain("Paragraph 7");
  });

  it("returns an error message when the page isn't an article", () => {
    const { document } = parseHTML(`<!doctype html><html><head><title>Home</title></head><body><a href="/x">x</a></body></html>`);
    let out = "";
    run(document, "https://daily.example/", (s: string) => { out = s; });
    expect(JSON.parse(out)).toEqual({ error: "Couldn't find an article here" });
  });
});
