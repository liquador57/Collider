import { describe, it, expect } from "vitest";
import { summarise, LlmError } from "../supabase/functions/_shared/llm.ts";
import { GROQ_MAX_ARTICLE_CHARS } from "../supabase/functions/_shared/config.ts";

const article = { url: "https://n.example/a", title: "T", text: "Body." };
const env = { geminiKey: "g", groqKey: "q" };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const geminiOk = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] } }] });
const groqOk = (text: string) => json(200, { choices: [{ message: { content: text } }] });

function fakeFetch(gemini: () => Response | Promise<Response>, groq: () => Response | Promise<Response>) {
  const calls: string[] = [];
  const fn = async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    if (url.includes("generativelanguage")) { calls.push("gemini"); return gemini(); }
    if (url.includes("groq.com")) { calls.push("groq"); return groq(); }
    throw new Error("unexpected " + url);
  };
  return { fn: fn as typeof fetch, calls };
}

describe("summarise model chain", () => {
  it("uses Gemini when it answers", async () => {
    const f = fakeFetch(() => geminiOk("Sum."), () => groqOk("x"));
    const r = await summarise(article, "ctx", env, f.fn);
    expect(r).toEqual({ summary_md: "Sum.", model: "gemini-3.5-flash-lite", fell_back: false, highlights: [], terms: [] });
    expect(f.calls).toEqual(["gemini"]);
  });

  it("falls back to Groq on a Gemini 429", async () => {
    const f = fakeFetch(() => json(429, { error: { status: "RESOURCE_EXHAUSTED" } }), () => groqOk("Groq sum."));
    const r = await summarise(article, "ctx", env, f.fn);
    expect(r).toEqual({ summary_md: "Groq sum.", model: "openai/gpt-oss-120b", fell_back: true, highlights: [], terms: [] });
  });

  it("falls back to Groq on a Gemini 503", async () => {
    const f = fakeFetch(() => json(503, { error: { message: "overloaded" } }), () => groqOk("ok"));
    expect((await summarise(article, "", env, f.fn)).fell_back).toBe(true);
  });

  it("falls back when Gemini times out", async () => {
    const f = fakeFetch(() => { throw new DOMException("timed out", "TimeoutError"); }, () => groqOk("ok"));
    expect((await summarise(article, "", env, f.fn)).model).toBe("openai/gpt-oss-120b");
  });

  it("does not fall back on a Gemini 400", async () => {
    const f = fakeFetch(() => json(400, { error: { message: "bad request" } }), () => groqOk("x"));
    await expect(summarise(article, "", env, f.fn)).rejects.toMatchObject({ status: 400, limitReached: false });
    expect(f.calls).toEqual(["gemini"]);
  });

  it("treats an empty Gemini answer as an error, not an empty summary", async () => {
    const f = fakeFetch(() => json(200, { candidates: [] }), () => groqOk("x"));
    await expect(summarise(article, "", env, f.fn)).rejects.toThrow(/empty summary/);
  });

  it("reports limitReached when both providers are limited", async () => {
    const f = fakeFetch(() => json(429, {}), () => json(429, {}));
    const err = await summarise(article, "", env, f.fn).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.limitReached).toBe(true);
  });

  it("reports limitReached when Gemini is limited and there is no Groq key", async () => {
    const f = fakeFetch(() => json(429, {}), () => groqOk("x"));
    const err = await summarise(article, "", { geminiKey: "g", groqKey: "" }, f.fn).catch((e) => e);
    expect(err.limitReached).toBe(true);
    expect(f.calls).toEqual(["gemini"]);
  });

  it("sends Groq a shorter article so it fits Groq's free per-minute token limit", async () => {
    let groqBody = "";
    const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("groq.com")) { groqBody = String(init?.body); return groqOk("ok"); }
      return json(429, {});
    }) as typeof fetch;
    await summarise({ ...article, text: "y".repeat(50000) }, "", env, fn);
    const user = JSON.parse(groqBody).messages[1].content as string;
    expect(user).toContain("y".repeat(GROQ_MAX_ARTICLE_CHARS) + "[…truncated]");
    expect(user).not.toContain("y".repeat(GROQ_MAX_ARTICLE_CHARS + 1));
  });

  it("treats Groq's 413 'request too large' as a limit, not a raw error", async () => {
    const f = fakeFetch(() => json(429, {}), () => json(413, { error: { message: "Request too large" } }));
    const err = await summarise(article, "", env, f.fn).catch((e) => e);
    expect(err.limitReached).toBe(true);
  });

  it("uses model overrides from env", async () => {
    const f = fakeFetch(() => geminiOk("s"), () => groqOk("x"));
    const r = await summarise(article, "", { ...env, geminiModel: "gemini-x" }, f.fn);
    expect(r.model).toBe("gemini-x");
  });
  it("returns the key passages separately from the summary", async () => {
    const f = fakeFetch(() => geminiOk("Sum.\n===KEY PASSAGES===\nThe bank raised rates by half a point."), () => groqOk("x"));
    const r = await summarise(article, "", env, f.fn);
    expect(r.summary_md).toBe("Sum.");
    expect(r.highlights).toEqual(["The bank raised rates by half a point."]);
  });
});
