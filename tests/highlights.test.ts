import { describe, it, expect } from "vitest";
import { splitHighlights } from "../supabase/functions/_shared/highlights.ts";
import { HIGHLIGHT_MARKER } from "../supabase/functions/_shared/config.ts";
import { locateQuotes } from "../extension/src/highlight.ts";

describe("splitHighlights (model reply → summary + key passages)", () => {
  it("separates the passages from the summary", () => {
    const raw = `The summary.\n\n${HIGHLIGHT_MARKER}\n- "The council approved the plan on Tuesday."\n- Costs will reach 12 million dollars over three years.`;
    expect(splitHighlights(raw)).toEqual({
      summary: "The summary.",
      highlights: ["The council approved the plan on Tuesday.", "Costs will reach 12 million dollars over three years."],
    });
  });

  it("returns the whole reply as the summary when there are no passages", () => {
    expect(splitHighlights("Just a summary.")).toEqual({ summary: "Just a summary.", highlights: [] });
  });

  it("drops passages that are too short or too long, and keeps at most twelve", () => {
    const lines = ["ok", "x".repeat(400), ...Array.from({ length: 15 }, (_, i) => `Important sentence number ${i} here.`)];
    const r = splitHighlights(`S\n${HIGHLIGHT_MARKER}\n${lines.join("\n")}`);
    expect(r.highlights).toHaveLength(12);
    expect(r.highlights[0]).toBe("Important sentence number 0 here.");
  });

  it("tolerates the marker wrapped in Markdown emphasis or a code fence", () => {
    const r = splitHighlights(`S\n\n**${HIGHLIGHT_MARKER}**\n1. A passage that is long enough.\n\`\`\``);
    expect(r).toEqual({ summary: "S", highlights: ["A passage that is long enough."] });
  });
});

describe("locateQuotes (find passages in the page's text)", () => {
  const nodes = ["The council ", "approved the plan", " on Tuesday.  Costs will\n reach 12 million dollars ", "over three years."];

  it("finds a passage that spans several text nodes", () => {
    const [hit] = locateQuotes(nodes, ["The council approved the plan on Tuesday."]);
    expect(hit).toEqual({ quote: 0, start: { node: 0, offset: 0 }, end: { node: 2, offset: 12 } });
  });

  it("ignores differences in spacing, case and curly quotes", () => {
    const [hit] = locateQuotes(["He said “no”   to the  DEAL today."], ['he said "no" to the deal']);
    expect(hit?.start).toEqual({ node: 0, offset: 0 });
    expect(hit?.end).toEqual({ node: 0, offset: 27 });
  });

  it("skips passages that aren't in the page", () => {
    expect(locateQuotes(nodes, ["Something the model invented."])).toEqual([]);
  });

  it("matches across a line break inside the page", () => {
    const [hit] = locateQuotes(nodes, ["Costs will reach 12 million dollars over three years."]);
    expect(hit?.start).toEqual({ node: 2, offset: 14 });
    expect(hit?.end).toEqual({ node: 3, offset: 17 });
  });

  it("still matches when the page is missing a space next to a link", () => {
    const [hit] = locateQuotes(["But that has changed since the", "Ukraine war", ", as Poland agreed."], ["But that has changed since the Ukraine war, as Poland agreed."]);
    expect(hit?.end).toEqual({ node: 2, offset: 19 });
  });

  it("matches a quote even when the model dropped its quotation marks", () => {
    const [hit] = locateQuotes(['\u201cEveryone is afraid of ending up in prison,\u201d she added.'], ["Everyone is afraid of ending up in prison, she added."]);
    expect(hit).toBeDefined();
  });
});
