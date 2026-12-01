import { describe, it, expect } from "vitest";
import { buildPrompt } from "../supabase/functions/_shared/prompt.ts";
import { FIXED_INSTRUCTION, MAX_ARTICLE_CHARS } from "../supabase/functions/_shared/config.ts";

const article = { url: "https://news.example/a", title: "Rates rise", text: "The bank raised rates.", source: "Example News" };

describe("buildPrompt", () => {
  it("puts the fixed instruction then the owner's context in the system prompt", () => {
    const p = buildPrompt(article, "Five bullets, focus on markets.");
    expect(p.system.indexOf(FIXED_INSTRUCTION)).toBe(0);
    expect(p.system).toContain("Five bullets, focus on markets.");
    expect(p.system.indexOf("Five bullets")).toBeGreaterThan(p.system.indexOf(FIXED_INSTRUCTION));
  });

  it("puts title, source and article text in the user message", () => {
    const p = buildPrompt(article, "");
    expect(p.user).toContain("Rates rise");
    expect(p.user).toContain("Example News");
    expect(p.user).toContain("The bank raised rates.");
  });

  it("truncates very long articles instead of rejecting them", () => {
    const long = "x".repeat(MAX_ARTICLE_CHARS + 5000);
    const p = buildPrompt({ ...article, text: long }, "");
    expect(p.user).toContain("x".repeat(MAX_ARTICLE_CHARS) + "[…truncated]");
    expect(p.user).not.toContain("x".repeat(MAX_ARTICLE_CHARS + 1));
  });
  it("lets the owner's format win over the default takeaway, and forbids repeating it", () => {
    const p = buildPrompt(article, "One paragraph only.");
    expect(p.system).toMatch(/owner's instructions .*take priority/i);
    expect(p.system).toMatch(/never repeat/i);
    // The owner's instructions come last, so they are the final word.
    expect(p.system.trim().endsWith("One paragraph only.")).toBe(true);
  });
});
