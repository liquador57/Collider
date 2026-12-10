import { describe, it, expect } from "vitest";
import { parseHTML } from "linkedom";
import { splitTerms } from "../supabase/functions/_shared/highlights.ts";
import { HIGHLIGHT_MARKER, TERMS_MARKER, TERMS_GUIDE } from "../supabase/functions/_shared/config.ts";
import { buildPrompt } from "../supabase/functions/_shared/prompt.ts";
import { summarise } from "../supabase/functions/_shared/llm.ts";
import { renderPanel, type PanelState } from "../extension/src/ui.ts";

describe("key terms from the model reply", () => {
  it("asks for terms that appear in the summary, with article context", () => {
    expect(buildPrompt({ url: "https://n.example/a", title: "T", text: "x" }, "").system).toContain(TERMS_GUIDE);
    expect(TERMS_GUIDE).toMatch(/exactly as written in the summary/);
  });
  it("splits terms off after the key passages", () => {
    const raw = `Sum about the Duma.\n${HIGHLIGHT_MARKER}\nThe Duma passed the law on Friday.\n${TERMS_MARKER}\n- **Duma** :: Russia's lower house of parliament, which passed the law.\n- bad line\n- x :: \n`;
    const r = splitTerms(raw);
    expect(r.rest).toBe(`Sum about the Duma.\n${HIGHLIGHT_MARKER}\nThe Duma passed the law on Friday.`);
    expect(r.terms).toEqual([{ term: "Duma", note: "Russia's lower house of parliament, which passed the law." }]);
  });
  it("returns no terms when the section is missing, and caps at 10", () => {
    expect(splitTerms("Just text.").terms).toEqual([]);
    const many = Array.from({ length: 14 }, (_, i) => `term${i} :: note ${i}`).join("\n");
    expect(splitTerms(`S\n${TERMS_MARKER}\n${many}`).terms).toHaveLength(10);
  });
  it("comes back from summarise alongside highlights", async () => {
    const text = `The Duma acted.\n${HIGHLIGHT_MARKER}\nThe Duma passed the new law.\n${TERMS_MARKER}\nDuma :: Russia's lower house.`;
    const fn = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 })) as typeof fetch;
    const r = await summarise({ url: "https://n.example/a", title: "T", text: "x" }, "", { geminiKey: "g", groqKey: "" }, fn);
    expect(r.summary_md).toBe("The Duma acted.");
    expect(r.highlights).toEqual(["The Duma passed the new law."]);
    expect(r.terms).toEqual([{ term: "Duma", note: "Russia's lower house." }]);
  });
});

function root() {
  const { document } = parseHTML("<!doctype html><html><body><div id=r></div></body></html>");
  return document.getElementById("r") as unknown as HTMLElement;
}
const state = (summary: string, terms: { term: string; note: string }[]): PanelState => ({
  status: "ready",
  article: { url: "https://n.example/a", title: "T", text: "" },
  result: { summary_md: summary, model: "m", fell_back: false, terms },
  saved: "no",
});

describe("underlined terms in the summary", () => {
  it("underlines the first match of each term, case-insensitively, inside the summary only", () => {
    const r = root();
    renderPanel(r, state("The **Duma** met. The duma voted on sanctions.\n\n- Sanctions widen", [
      { term: "Duma", note: "Lower house." }, { term: "sanctions", note: "Penalties on Russia." }, { term: "absent", note: "x" },
    ]), { summarise() {}, save() {}, openSettings() {} });
    const marks = [...r.querySelectorAll(".body .term")];
    expect(marks.map((m) => m.textContent)).toEqual(["Duma", "sanctions"]);
    expect(marks[0].parentElement!.tagName).toBe("STRONG");
    expect(marks[1].getAttribute("data-note")).toBe("Penalties on Russia.");
    expect(marks[1].getAttribute("tabindex")).toBe("0");
    expect(r.querySelector("h3 .term")).toBeNull();
  });
  it("keeps notes as text, never HTML", () => {
    const r = root();
    renderPanel(r, state("About NATO.", [{ term: "NATO", note: "<img src=x onerror=alert(1)>" }]), { summarise() {}, save() {}, openSettings() {} });
    expect(r.querySelector(".body img")).toBeNull();
    expect(r.querySelector(".term")!.getAttribute("data-note")).toContain("<img");
  });
  it("matches whole words only", () => {
    const r = root();
    renderPanel(r, state("Cartels and art.", [{ term: "art", note: "n" }]), { summarise() {}, save() {}, openSettings() {} });
    expect(r.querySelector(".term")!.previousSibling!.textContent).toBe("Cartels and ");
  });
});
