import { describe, it, expect, vi } from "vitest";
import { parseHTML } from "linkedom";
import { chipTerm, sentenceAround } from "../extension/src/explain.ts";
import { explainCache } from "../extension/src/cache.ts";
import { renderPanel, type PanelState } from "../extension/src/ui.ts";

const { document } = parseHTML(`<html><body><p id=p>Text</p><input id=i><textarea id=t></textarea>
  <div contenteditable="true"><span id=ce>x</span></div></body></html>`);
const el = (id: string) => document.getElementById(id) as unknown as Element;

describe("Explain chip selection rules", () => {
  it("accepts 1 to 8 words in the article", () => {
    expect(chipTerm("  quantitative   easing ", el("p"))).toBe("quantitative easing");
    expect(chipTerm("one two three four five six seven eight", el("p"))).not.toBeNull();
  });
  it("rejects empty selections and more than 8 words", () => {
    expect(chipTerm("   ", el("p"))).toBeNull();
    expect(chipTerm("one two three four five six seven eight nine", el("p"))).toBeNull();
    expect(chipTerm("x".repeat(121), el("p"))).toBeNull();
  });
  it("never shows in inputs, textareas or editable areas", () => {
    expect(chipTerm("word", el("i"))).toBeNull();
    expect(chipTerm("word", el("t"))).toBeNull();
    expect(chipTerm("word", el("ce"))).toBeNull();
  });
});

describe("sentenceAround", () => {
  it("returns the sentence that holds the selection", () => {
    const text = "First one. The bank ended quantitative easing today. Last one.";
    expect(sentenceAround(text, text.indexOf("quantitative"), 12)).toBe("The bank ended quantitative easing today.");
  });
  it("keeps it to 400 characters around the term", () => {
    const text = "a ".repeat(500) + "TERM " + "b ".repeat(500);
    const s = sentenceAround(text, text.indexOf("TERM"), 4);
    expect(s.length).toBeLessThanOrEqual(400);
    expect(s).toContain("TERM");
  });
});

function memArea() {
  const data: Record<string, any> = {};
  return {
    data,
    async get(key: string) { return key in data ? { [key]: data[key] } : {}; },
    async set(items: Record<string, any>) { Object.assign(data, items); },
    async remove(keys: string[]) { for (const k of keys) delete data[k]; },
  };
}
const ans = (t: string) => ({ term: t, explanation_md: "means " + t, model: "m", fell_back: false });

describe("explainCache", () => {
  it("finds an explanation by term (any case) and url", async () => {
    const c = explainCache(memArea());
    await c.put("NATO", "https://n.example/a", ans("NATO"));
    expect((await c.get("nato", "https://n.example/a"))?.explanation_md).toBe("means NATO");
    expect(await c.get("nato", "https://n.example/b")).toBeNull();
  });
  it("keeps at most 300 explanations, separate from summaries", async () => {
    const area = memArea();
    const c = explainCache(area);
    for (let i = 0; i < 305; i++) await c.put("t" + i, "https://n.example/a", ans("t" + i));
    expect(await c.get("t0", "https://n.example/a")).toBeNull();
    expect(await c.get("t304", "https://n.example/a")).not.toBeNull();
    expect(Object.keys(area.data).filter((k) => k.startsWith("explain:") && k !== "explain:index").length).toBe(300);
    expect(Object.keys(area.data).some((k) => k.startsWith("cache:"))).toBe(false);
  });
});

function root() {
  const { document } = parseHTML("<!doctype html><html><body><div id=r></div></body></html>");
  return document.getElementById("r") as unknown as HTMLElement;
}
const ready = (extra: Partial<PanelState> = {}): PanelState => ({
  status: "ready",
  article: { url: "https://n.example/a", title: "T", text: "" },
  result: { summary_md: "Sum.", model: "m", fell_back: false },
  saved: "no",
  ...extra,
});
const base = { summarise() {}, save() {}, openSettings() {} };

describe("panel word lookup", () => {
  it("shows an Explain input under the summary and sends the typed word", () => {
    const r = root();
    const explain = vi.fn();
    renderPanel(r, ready(), { ...base, explain });
    const input = r.querySelector<HTMLInputElement>("form.ex input")!;
    expect(input).toBeTruthy();
    input.value = "  inflation ";
    r.querySelector("form.ex")!.dispatchEvent(new (r.ownerDocument.defaultView as any).Event("submit"));
    expect(explain).toHaveBeenCalledWith("inflation");
  });
  it("shows the answer inline, escaped through the Markdown renderer", () => {
    const r = root();
    renderPanel(r, ready({ explain: { term: "x", status: "ready", explanation_md: "**Bold** <img src=x onerror=alert(1)>" } }), { ...base, explain() {} });
    const out = r.querySelector(".ex-out")!;
    expect(out.innerHTML).toContain("<strong>Bold</strong>");
    expect(out.querySelector("img")).toBeNull();
  });
  it("shows loading and error states", () => {
    const r = root();
    renderPanel(r, ready({ explain: { term: "x", status: "loading" } }), { ...base, explain() {} });
    expect(r.querySelector(".ex-out")!.textContent).toMatch(/Looking up/);
    renderPanel(r, ready({ explain: { term: "x", status: "error", error: "Free limits reached" } }), { ...base, explain() {} });
    expect(r.querySelector(".ex-out .err")!.textContent).toContain("Free limits reached");
  });
  it("lists up to 5 earlier lookups in a collapsible Glossary", () => {
    const r = root();
    const glossary = Array.from({ length: 7 }, (_, i) => ({ term: "w" + i, explanation_md: "m" + i }));
    renderPanel(r, ready({ glossary }), { ...base, explain() {} });
    const g = r.querySelector("details.gl")!;
    expect(g.querySelector("summary")!.textContent).toContain("Glossary");
    expect(g.querySelectorAll("dt").length).toBe(5);
  });
  it("shows no Explain input without the explain action", () => {
    const r = root();
    renderPanel(r, ready(), base);
    expect(r.querySelector("form.ex")).toBeNull();
  });
});
