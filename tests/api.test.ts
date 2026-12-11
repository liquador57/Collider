import { describe, it, expect } from "vitest";
import { apiClient, nextPacificMidnight } from "../extension/src/api.ts";

const cfg = { backendUrl: "https://p.supabase.co/functions/v1/collider/", token: "tok" };
const article = { url: "https://n.example/a", title: "T", text: "Body." };

function fake(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fn, calls };
}

describe("apiClient", () => {
  it("sends the token header to the right route", async () => {
    const f = fake(200, { summary_md: "S", model: "m", fell_back: false });
    const r = await apiClient(cfg, f.fn).summarise(article, "laptop");
    expect(r.summary_md).toBe("S");
    expect(f.calls[0].url).toBe("https://p.supabase.co/functions/v1/collider/summarise");
    expect(new Headers(f.calls[0].init.headers).get("x-collider-token")).toBe("tok");
    expect(JSON.parse(f.calls[0].init.body as string)).toMatchObject({ url: article.url, device: "laptop" });
  });

  it("turns a limit-reached 429 into a friendly message with the reset time", async () => {
    const f = fake(429, { error: "Free limits reached", limitReached: true });
    await expect(apiClient(cfg, f.fn).summarise(article, "laptop")).rejects.toThrow(/^Free limits reached — resets at .+/);
  });

  it("passes the server's error message through", async () => {
    const f = fake(500, { error: "Database error 503: paused" });
    await expect(apiClient(cfg, f.fn).getSettings()).rejects.toThrow("Database error 503: paused");
  });

  it("says the backend is paused when Supabase answers with a non-JSON error", async () => {
    const fn = (async () => new Response("<html>Project paused</html>", { status: 540 })) as typeof fetch;
    await expect(apiClient(cfg, fn).getSettings()).rejects.toThrow(
      "Backend paused — open the Supabase dashboard to resume",
    );
  });

  it("doesn't call a web page (like the Supabase dashboard) a successful connection", async () => {
    const fn = (async () => new Response("<!doctype html><html>Supabase dashboard</html>", { status: 200 })) as typeof fetch;
    await expect(apiClient({ backendUrl: "https://supabase.com/dashboard/project/abc", token: "t" }, fn).getSettings())
      .rejects.toThrow(/isn't Collider's backend.*functions\/v1\/collider/);
  });

  it("rejects settings replies that don't look like Collider's", async () => {
    const fn = (async () => new Response(JSON.stringify({ hello: 1 }), { status: 200 })) as typeof fetch;
    await expect(apiClient(cfg, fn).getSettings()).rejects.toThrow(/isn't Collider's backend/);
  });

  it("explains a wrong token", async () => {
    const f = fake(401, { error: "Wrong or missing Collider token" });
    await expect(apiClient(cfg, f.fn).getSettings()).rejects.toThrow(/token/);
  });

  it("says when the backend isn't configured", async () => {
    await expect(apiClient({ backendUrl: "", token: "" }, fake(200, {}).fn).getSettings()).rejects.toThrow(/settings/i);
  });

  it("explains a network failure", async () => {
    const fn = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
    await expect(apiClient(cfg, fn).getSettings()).rejects.toThrow(/Can't reach the Collider backend/);
  });
});

describe("nextPacificMidnight", () => {
  it("finds the next midnight in Los Angeles (PST, winter)", () => {
    expect(nextPacificMidnight(new Date("2026-11-27T10:00:00Z")).toISOString()).toBe("2026-11-28T08:00:00.000Z");
  });
  it("handles daylight time (PDT, summer)", () => {
    expect(nextPacificMidnight(new Date("2026-07-01T10:00:00Z")).toISOString()).toBe("2026-07-02T07:00:00.000Z");
  });
});

import { noteMarkdown } from "../extension/src/api.ts";
describe("what gets saved to Obsidian", () => {
  it("adds the key points under the summary", () => {
    expect(noteMarkdown({ summary_md: "Sum.", model: "m", fell_back: false, highlights: ["First point here.", "Second point here."] }))
      .toBe("Sum.\n\n## Key points\n\n- First point here.\n- Second point here.");
  });
  it("saves just the summary when there are no key points", () => {
    expect(noteMarkdown({ summary_md: "Sum.", model: "m", fell_back: false })).toBe("Sum.");
  });
});

describe("graph links in the saved note", () => {
  it("lists key terms as Obsidian links so notes on the same topic connect", () => {
    const md = noteMarkdown({ summary_md: "Sum.", model: "m", fell_back: false,
      terms: [{ term: "Kaliningrad", note: "A Russian exclave." }, { term: "EU [bloc] | #1", note: "Union." }] });
    expect(md).toBe("Sum.\n\n## Key terms\n\n- [[Kaliningrad]]: A Russian exclave.\n- [[EU bloc 1]]: Union.");
  });
});

describe("my thoughts in the saved note", () => {
  it("adds a My thoughts section after the summary parts", () => {
    expect(noteMarkdown({ summary_md: "Sum.", model: "m", fell_back: false, highlights: ["First point here."] }, "  I doubt it.\nNeeds a source. "))
      .toBe("Sum.\n\n## Key points\n\n- First point here.\n\n## My thoughts\n\nI doubt it.\nNeeds a source.");
  });
  it("leaves the section out when there are no thoughts", () => {
    expect(noteMarkdown({ summary_md: "Sum.", model: "m", fell_back: false }, "   ")).toBe("Sum.");
  });
});
