import { describe, it, expect } from "vitest";
import { parseHTML } from "linkedom";
import { checkGeminiKey, directClient, NO_SAVING } from "../extension/src/direct.ts";
import { withDefaults } from "../extension/src/ext.ts";
import { renderPanel, type PanelState } from "../extension/src/ui.ts";

const article = { url: "https://n.example/a", title: "Budget agreed", text: "The budget passed on Tuesday." };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const geminiOk = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] } }] });

function recorder(answer: () => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => { calls.push({ url: String(input), init }); return answer(); }) as typeof fetch;
  return { fn, calls };
}

describe("Just summaries mode: Gemini straight from the browser", () => {
  it("summarises with the reader's key and their own context paragraph, and nothing else is contacted", async () => {
    const f = recorder(() => geminiOk("The budget passed."));
    const client = directClient({ geminiKey: " key-1 ", contextLocal: "Two sentences." }, async () => {}, f.fn);
    const r = await client.summarise(article, "laptop");
    expect(r.summary_md).toBe("The budget passed.");
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].url).toContain("generativelanguage.googleapis.com");
    expect((f.calls[0].init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("key-1");
    expect(String(f.calls[0].init!.body)).toContain("Two sentences.");
  });

  it("explains words and answers questions the same way", async () => {
    const f = recorder(() => geminiOk("A yearly spending plan."));
    const client = directClient({ geminiKey: "k", contextLocal: "" }, async () => {}, f.fn);
    expect((await client.explain({ term: "budget", sentence: "", title: "T", url: article.url })).explanation_md).toBe("A yearly spending plan.");
    expect((await client.ask({ question: "When?", title: "T", url: article.url, text: article.text })).answer_md).toBe("A yearly spending plan.");
  });

  it("keeps the context paragraph in the browser", async () => {
    let saved = "";
    const client = directClient({ geminiKey: "k", contextLocal: "Old." }, async (t) => { saved = t; }, recorder(() => geminiOk("x")).fn);
    expect((await client.getSettings()).context_paragraph).toBe("Old.");
    await client.putSettings("Bullets please.");
    expect(saved).toBe("Bullets please.");
  });

  it("refuses to save or sync, because there's nowhere to save to", async () => {
    const client = directClient({ geminiKey: "k", contextLocal: "" }, async () => {}, recorder(() => geminiOk("x")).fn);
    await expect(client.save(article, { summary_md: "s", model: "m", fell_back: false }, "laptop")).rejects.toThrow(NO_SAVING);
    await expect(client.listUnsynced()).rejects.toThrow(NO_SAVING);
  });

  it("says plainly what's wrong: no key, a bad key, or the daily limit", async () => {
    const none = directClient({ geminiKey: "", contextLocal: "" }, async () => {}, recorder(() => geminiOk("x")).fn);
    await expect(none.summarise(article, "laptop")).rejects.toThrow(/paste your Gemini key/);

    const bad = directClient({ geminiKey: "k", contextLocal: "" }, async () => {},
      recorder(() => json(400, { error: { message: "API key not valid. Please pass a valid API key." } })).fn);
    await expect(bad.summarise(article, "laptop")).rejects.toThrow(/key wasn't accepted/);

    const limited = directClient({ geminiKey: "k", contextLocal: "" }, async () => {}, recorder(() => json(429, {})).fn);
    await expect(limited.summarise(article, "laptop")).rejects.toThrow(/free limit is used up for today/);
  });
});

describe("checkGeminiKey", () => {
  it("only lists models, so testing a key costs none of its quota", async () => {
    const f = recorder(() => json(200, { models: [] }));
    expect(await checkGeminiKey("abc", f.fn)).toBe("");
    expect(f.calls[0].url).toMatch(/\/v1beta\/models\?pageSize=1$/);
    expect(f.calls[0].init?.method ?? "GET").toBe("GET");
  });

  it("explains a rejected or missing key", async () => {
    expect(await checkGeminiKey("abc", recorder(() => json(400, {})).fn)).toMatch(/wasn't accepted/);
    expect(await checkGeminiKey("  ", recorder(() => json(200, {})).fn)).toMatch(/Paste your Gemini key/);
  });
});

describe("which mode a browser starts in", () => {
  it("a fresh install starts in Just summaries mode", () => {
    expect(withDefaults({}).mode).toBe("simple");
  });

  it("an existing setup with a backend stays in full mode after the update", () => {
    expect(withDefaults({ backendUrl: "https://x.supabase.co/functions/v1/collider", token: "t" }).mode).toBe("full");
  });

  it("a mode chosen in settings is kept", () => {
    expect(withDefaults({ backendUrl: "https://x", token: "t", mode: "simple" }).mode).toBe("simple");
  });
});

describe("panel in Just summaries mode", () => {
  const ready = (noSave: boolean): PanelState => ({
    status: "ready",
    article: { url: article.url, title: "Budget agreed", text: "", source: "The Daily" },
    result: { summary_md: "The budget passed.", model: "gemini", fell_back: false },
    saved: "no",
    noSave,
  });
  const actions = { summarise() {}, save() {}, openSettings() {}, setThoughts() {} };
  const root = () => parseHTML("<!doctype html><html><body><div id=r></div></body></html>").document.getElementById("r") as unknown as HTMLElement;

  it("has no Save button or My thoughts box, but can still regenerate", () => {
    const r = root();
    renderPanel(r, ready(true), actions);
    expect(r.querySelector('[data-act="save"]')).toBeNull();
    expect(r.querySelector("textarea.thoughts")).toBeNull();
    expect(r.querySelector('[data-act="regenerate"]')).not.toBeNull();
  });

  it("full mode still shows both", () => {
    const r = root();
    renderPanel(r, ready(false), actions);
    expect(r.querySelector('[data-act="save"]')).not.toBeNull();
    expect(r.querySelector("textarea.thoughts")).not.toBeNull();
  });
});
