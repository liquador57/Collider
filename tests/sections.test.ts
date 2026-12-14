import { describe, it, expect } from "vitest";
import { summarise } from "../supabase/functions/_shared/llm.ts";
import { buildPrompt } from "../supabase/functions/_shared/prompt.ts";
import { HIGHLIGHT_MARKER, TERMS_MARKER } from "../supabase/functions/_shared/config.ts";

const article = { url: "https://n.example/a", title: "T", text: "The museum opened a new shop last year. ".repeat(30) };
const env = { geminiKey: "g", groqKey: "" };
const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
const SECTIONS = `${HIGHLIGHT_MARKER}\nThe museum opened a new shop last year.\n${TERMS_MARKER}\nmuseum :: The one with the shop.`;

function gemini(...replies: (() => Response)[]) {
  const bodies: string[] = [];
  const fn = (async (_u: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(String(init?.body));
    return replies[bodies.length - 1]();
  }) as typeof fetch;
  return { fn, bodies };
}

describe("when the model leaves out the key passages", () => {
  it("reminds the model of both sections after the article text", () => {
    const { user } = buildPrompt(article, "No heading, no bullet points.");
    const after = user.slice(user.lastIndexOf(article.text.slice(-40)));
    expect(after).toContain(HIGHLIGHT_MARKER);
    expect(after).toContain(TERMS_MARKER);
  });

  it("asks once more for only the missing sections, and keeps the summary", async () => {
    const f = gemini(() => ok("The museum has a shop."), () => ok(SECTIONS));
    const r = await summarise(article, "ctx", env, f.fn);
    expect(f.bodies).toHaveLength(2);
    expect(f.bodies[1]).toContain("The museum has a shop.");
    expect(r.summary_md).toBe("The museum has a shop.");
    expect(r.highlights).toEqual(["The museum opened a new shop last year."]);
    expect(r.terms).toEqual([{ term: "museum", note: "The one with the shop." }]);
  });

  it("does not ask again when the passages are there, even without terms", async () => {
    const f = gemini(() => ok(`S.\n${HIGHLIGHT_MARKER}\nThe museum opened a new shop last year.`));
    expect((await summarise(article, "", env, f.fn)).terms).toEqual([]);
    expect(f.bodies).toHaveLength(1);
  });

  it("keeps terms from the first reply if it had them", async () => {
    const f = gemini(() => ok(`S.\n${TERMS_MARKER}\nshop :: First note.`), () => ok(SECTIONS));
    const r = await summarise(article, "", env, f.fn);
    expect(r.terms).toEqual([{ term: "shop", note: "First note." }]);
    expect(r.highlights).toHaveLength(1);
  });

  it("still returns the summary if the second request fails or comes back empty", async () => {
    for (const second of [() => new Response("{}", { status: 503 }), () => new Response("{}", { status: 429 }), () => ok("Sorry.")]) {
      const f = gemini(() => ok("S."), second);
      const r = await summarise(article, "", env, f.fn);
      expect(r).toMatchObject({ summary_md: "S.", highlights: [], terms: [] });
      expect(f.bodies).toHaveLength(2);
    }
  });
});
