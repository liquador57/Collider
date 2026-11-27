import { describe, it, expect } from "vitest";
import { mdToHtml } from "../extension/src/markdown.ts";

describe("mdToHtml", () => {
  it("renders bold, italics, bullets and headings", () => {
    const html = mdToHtml("## Key points\n**Takeaway.** It *rose*.\n\n- one\n- two");
    expect(html).toContain("<h4>Key points</h4>");
    expect(html).toContain("<strong>Takeaway.</strong> It <em>rose</em>.");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
  });

  it("renders numbered lists", () => {
    expect(mdToHtml("1. a\n2. b")).toContain("<ol><li>a</li><li>b</li></ol>");
  });

  it("escapes HTML from the model so a page can't inject script", () => {
    const html = mdToHtml('<img src=x onerror="alert(1)"> <script>bad()</script>');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;");
  });

  it("only allows http(s) links", () => {
    expect(mdToHtml("[ok](https://a.example)")).toContain('<a href="https://a.example" target="_blank" rel="noopener noreferrer">ok</a>');
    expect(mdToHtml("[bad](javascript:alert(1))")).not.toContain("href=\"javascript");
  });
});
