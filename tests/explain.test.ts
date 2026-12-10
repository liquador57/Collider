import { describe, it, expect, beforeEach } from "vitest";
import { explain, LlmError } from "../supabase/functions/_shared/llm.ts";
import { buildExplainPrompt, capWords } from "../supabase/functions/_shared/prompt.ts";
import { handle, type Deps } from "../supabase/functions/collider/handler.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const geminiOk = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] } }] });

describe("explain prompt", () => {
  it("asks for a short plain-English meaning, general first, then in this article", () => {
    const p = buildExplainPrompt({ term: "quantitative easing", sentence: "The bank ended quantitative easing.", title: "Rates", url: "https://n.example/a" });
    expect(p.system).toMatch(/60 words/);
    expect(p.system).toMatch(/never invent/i);
    expect(p.user).toContain("quantitative easing");
    expect(p.user).toContain("The bank ended quantitative easing.");
  });

  it("leaves out the sentence part for typed lookups", () => {
    const p = buildExplainPrompt({ term: "NATO", sentence: "", title: "T", url: "https://n.example/a" });
    expect(p.user).not.toMatch(/Sentence/);
  });

  it("caps an answer at 60 words", () => {
    const long = Array.from({ length: 90 }, (_, i) => "w" + i).join(" ");
    expect(capWords(long, 60).split(/\s+/).length).toBe(60);
    expect(capWords("short answer", 60)).toBe("short answer");
  });
});

describe("explain model chain", () => {
  const input = { term: "NATO", sentence: "", title: "T", url: "https://n.example/a" };
  it("returns the explanation from Gemini", async () => {
    const fn = (async () => geminiOk("A military alliance.")) as typeof fetch;
    expect(await explain(input, { geminiKey: "g", groqKey: "" }, fn))
      .toEqual({ term: "NATO", explanation_md: "A military alliance.", model: "gemini-3.5-flash-lite", fell_back: false });
  });
  it("reports limitReached like summarise", async () => {
    const fn = (async () => json(429, {})) as typeof fetch;
    const err = await explain(input, { geminiKey: "g", groqKey: "" }, fn).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.limitReached).toBe(true);
  });
});

describe("POST /explain", () => {
  const BASE = "https://p.supabase.co/functions/v1/collider";
  const req = (body: unknown, token: string | null = "secret") => {
    const headers = new Headers({ "content-type": "application/json" });
    if (token) headers.set("x-collider-token", token);
    return new Request(BASE + "/explain", { method: "POST", headers, body: JSON.stringify(body) });
  };
  let seen: any;
  let deps: Deps;
  beforeEach(() => {
    seen = null;
    deps = {
      store: { async getSettings() { return { context_paragraph: "" }; } } as any,
      token: "secret",
      extractJs: "",
      summariseFn: async () => { throw new Error("not used"); },
      explainFn: async (i) => { seen = i; return { term: i.term, explanation_md: "Means x.", model: "m", fell_back: false }; },
    };
  });

  it("needs the token", async () => {
    expect((await handle(req({ term: "x", url: "https://n.example/a" }, null), deps)).status).toBe(401);
  });

  it("sends only term, sentence, title and url to the model", async () => {
    const res = await handle(req({ term: "  NATO ", sentence: "s".repeat(900), title: "T", url: "https://n.example/a", text: "FULL ARTICLE" }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ term: "NATO", explanation_md: "Means x." });
    expect(Object.keys(seen).sort()).toEqual(["sentence", "term", "title", "url"]);
    expect(seen.term).toBe("NATO");
    expect(seen.sentence.length).toBe(400);
  });

  it("rejects a missing term, a too-long term and a bad url", async () => {
    expect((await handle(req({ term: " ", url: "https://n.example/a" }), deps)).status).toBe(400);
    expect((await handle(req({ term: "x".repeat(121), url: "https://n.example/a" }), deps)).status).toBe(400);
    expect((await handle(req({ term: "x", url: "nope" }), deps)).status).toBe(400);
  });

  it("maps limit errors like /summarise", async () => {
    deps.explainFn = async () => { throw new LlmError("Free limits reached", 429, true); };
    const res = await handle(req({ term: "x", url: "https://n.example/a" }), deps);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ limitReached: true });
  });
});
