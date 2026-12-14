import { describe, it, expect } from "vitest";
import { parseHTML } from "linkedom";
import { ask, LlmError } from "../supabase/functions/_shared/llm.ts";
import { buildAskPrompt } from "../supabase/functions/_shared/prompt.ts";
import { GROQ_MAX_ARTICLE_CHARS } from "../supabase/functions/_shared/config.ts";
import { handle, type Deps } from "../supabase/functions/collider/handler.ts";
import { isQuestion } from "../extension/src/explain.ts";
import { renderPanel, type PanelState } from "../extension/src/ui.ts";

describe("isQuestion", () => {
  it("treats words and short phrases as lookups", () => {
    for (const t of ["exclave", "quantitative easing", "NATO", "Volker Türk"]) expect(isQuestion(t)).toBe(false);
  });
  it("treats questions as questions", () => {
    for (const t of ["why did Estonia close the border", "What happens next?", "how many people died", "is this good for Russia",
      "Does the EU plan sanctions", "explain why the sirens went off", "tell me more about the blockade rumours please now"])
      expect(isQuestion(t)).toBe(true);
  });
});

const input = { question: "Why did Estonia close the border?", title: "T", url: "https://n.example/a", text: "Estonia closed it for security." };

describe("ask prompt", () => {
  it("answers from the article and says when the article doesn't cover it", () => {
    const p = buildAskPrompt(input);
    expect(p.system).toMatch(/article/i);
    expect(p.system).toMatch(/doesn't say|does not say/i);
    expect(p.user).toContain("Estonia closed it for security.");
    expect(p.user).toContain("Why did Estonia close the border?");
  });
  it("shortens the article for the smaller fallback", () => {
    expect(buildAskPrompt({ ...input, text: "y".repeat(50000) }, GROQ_MAX_ARTICLE_CHARS).user).not.toContain("y".repeat(GROQ_MAX_ARTICLE_CHARS + 1));
  });
});

describe("ask", () => {
  it("returns the answer", async () => {
    const fn = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "For security." }] } }] }), { status: 200 })) as typeof fetch;
    expect(await ask(input, { geminiKey: "g", groqKey: "" }, fn)).toEqual({ question: input.question, answer_md: "For security.", model: "gemini-3.5-flash-lite", fell_back: false });
  });
});

describe("POST /ask", () => {
  const req = (b: unknown, token = "secret") => new Request("https://p.supabase.co/functions/v1/collider/ask",
    { method: "POST", headers: { "x-collider-token": token, "content-type": "application/json" }, body: JSON.stringify(b) });
  const deps = (fn: any): Deps => ({ store: {} as any, token: "secret", extractJs: "", summariseFn: async () => { throw 0; }, askFn: fn });
  it("needs the token, a question, a url and the article", async () => {
    const ok = async () => ({ question: "q", answer_md: "a", model: "m", fell_back: false });
    expect((await handle(req(input, "nope"), deps(ok))).status).toBe(401);
    expect((await handle(req({ ...input, question: " " }), deps(ok))).status).toBe(400);
    expect((await handle(req({ ...input, question: "x".repeat(501) }), deps(ok))).status).toBe(400);
    expect((await handle(req({ ...input, url: "nope" }), deps(ok))).status).toBe(400);
    expect((await handle(req({ ...input, text: "" }), deps(ok))).status).toBe(400);
    expect((await handle(req(input), deps(ok))).status).toBe(200);
  });
  it("passes only question, title, url and text, and maps limits", async () => {
    let seen: any;
    await handle(req({ ...input, extra: "x" }), deps(async (i: any) => { seen = i; return {}; }));
    expect(Object.keys(seen).sort()).toEqual(["question", "text", "title", "url"]);
    const res = await handle(req(input), deps(async () => { throw new LlmError("Free limits reached", 429, true); }));
    expect(res.status).toBe(429);
  });
});

function root() {
  const { document } = parseHTML("<!doctype html><html><body><div id=r></div></body></html>");
  return document.getElementById("r") as unknown as HTMLElement;
}
const ready = (extra: Partial<PanelState> = {}): PanelState => ({
  status: "ready", article: { url: "https://n.example/a", title: "T", text: "" },
  result: { summary_md: "Sum.", model: "m", fell_back: false }, saved: "no", ...extra,
});

describe("panel box takes questions too", () => {
  it("invites words or questions", () => {
    const r = root();
    renderPanel(r, ready(), { summarise() {}, save() {}, openSettings() {}, explain() {} });
    expect(r.querySelector("form.ex input")!.getAttribute("placeholder")).toMatch(/question/i);
  });
  it("shows a question's answer and a thinking state", () => {
    const r = root();
    const a = { summarise() {}, save() {}, openSettings() {}, explain() {} };
    renderPanel(r, ready({ explain: { term: "Why now?", status: "loading", question: true } }), a);
    expect(r.querySelector(".ex-out")!.textContent).toMatch(/Thinking/);
    renderPanel(r, ready({ explain: { term: "Why now?", status: "ready", question: true, explanation_md: "Because." } }), a);
    expect(r.querySelector(".ex-out .ex-term")!.textContent).toBe("Why now?");
    expect(r.querySelector(".ex-out .ex-term")!.classList.contains("q")).toBe(true);
  });
});
