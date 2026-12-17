import { describe, it, expect } from "vitest";
import { boldPhrases, checkLocal, checkNumbers, ensureLoaded, findLines, LOCAL_CONTEXT, LOCAL_MODEL, splitSentences, summariseLocally } from "../extension/src/local.ts";
import { locateQuotes } from "../extension/src/highlight.ts";

describe("splitSentences", () => {
  it("splits glued paragraphs and keeps each sentence exactly as written", () => {
    const text = 'The council met on Monday.It voted to close two pools."We had no choice," said Mr. Reed.\nTo view this video please enable JavaScript';
    const s = splitSentences(text);
    expect(s).toEqual(["The council met on Monday.", "It voted to close two pools.", '"We had no choice," said Mr. Reed.']);
    for (const x of s) expect(text.includes(x)).toBe(true);
  });

  it("doesn't split numbers or initials", () => {
    expect(splitSentences("Rates rose to 5.25% in the U.S. last year, said J. Smith of the bank.")).toHaveLength(1);
  });
});

describe("checkNumbers", () => {
  const article = "Since May, 13,037 cases and 6,495 deaths have been recorded. About 4,000 people use the pools.";
  it("corrects 'over' when the article's number is just below", () => {
    expect(checkNumbers("There were over 6,500 deaths.", article).text).toBe("There were nearly 6,500 deaths.");
  });
  it("accepts rounding that points the right way", () => {
    expect(checkNumbers("Cases passed 13,000, with more than 13,000 recorded.", article)).toEqual({ text: "Cases passed 13,000, with more than 13,000 recorded.", unknown: [] });
  });
  it("lists numbers the article doesn't have", () => {
    expect(checkNumbers("About 9,000 people were hurt.", article).unknown).toEqual(["9,000"]);
  });
});

describe("findLines", () => {
  it("finds the line that shares the rare words", () => {
    const lines = ["The minister spoke on Monday.", "Ituri and North Kivu account for 98 per cent of new cases.", "The minister thanked staff."];
    expect(findLines(lines, "Almost all new cases are in Ituri and North Kivu.", 1)).toEqual([1]);
  });
});

describe("boldPhrases", () => {
  it("bolds the first mention of each phrase, whole words only", () => {
    expect(boldPhrases("Ann Reed met Annette in Marlow. Marlow voted.", ["Ann Reed", "Marlow", "Ann"]))
      .toBe("**Ann Reed** met Annette in **Marlow**. Marlow voted.");
  });
});

/** A pretend LM Studio. It answers each step of the method by what the request asks, since checks run side by side. */
interface Script {
  draft: string;
  /** Sentence → the wrong words the checker reports (missing = nothing wrong). */
  wrong?: Record<string, string>;
  /** Sentence with a mistake → its repaired version. */
  fixes?: Record<string, string>;
  phrases?: string[];
  notes?: Record<string, string>;
}
function fakeLmStudio(script: Script) {
  const seen: any[] = [];
  const fetchFn = (async (url: string, init: any) => {
    if (url.endsWith("/api/v1/models")) {
      return new Response(JSON.stringify({ models: [{ key: LOCAL_MODEL, loaded_instances: [{ id: LOCAL_MODEL, config: { context_length: LOCAL_CONTEXT } }] }] }));
    }
    const body = JSON.parse(init.body);
    seen.push(body);
    const q: string = body.messages[1].content;
    let reply: string;
    if (q.includes("Sentence to check:")) {
      const sentence = q.split("Sentence to check:\n")[1].split("\n\n")[0];
      const w = script.wrong?.[sentence];
      reply = w ? `EVIDENCE: x\nPROBLEM: not in the article\nCORRECT: no\nWRONG WORDS: ${w}` : "EVIDENCE: x\nPROBLEM: none\nCORRECT: yes\nWRONG WORDS: none";
    } else if (q.includes("has a mistake")) {
      reply = script.fixes?.[q.split("This sentence has a mistake:\n")[1].split("\n\n")[0]] ?? "";
    } else if (q.includes("Pick the 4 to 6")) {
      reply = (script.phrases ?? ["Marlow"]).join("\n");
    } else if (q.includes("Explain \"")) {
      reply = script.notes?.[q.match(/Explain "([^"]+)"/)![1]] ?? "A thing.";
    } else reply = script.draft;
    return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchFn, seen };
}

describe("summariseLocally", () => {
  const article = {
    url: "https://n.example/pools",
    title: "Marlow to close two pools",
    text: "The city council in Marlow voted on Tuesday to close two of its five pools. Heating costs have doubled since 2022, the council said. Swimming clubs say children will miss lessons. Council leader Ann Reed says the other pools will open for longer.",
  };

  it("drafts, checks every sentence, then bolds and explains the key terms, with exact quotes as key points", async () => {
    const { fetchFn, seen } = fakeLmStudio({
      draft: "Marlow council voted on Tuesday to close two of its five pools. Heating costs have doubled since 2022. Council leader Ann Reed says the others will open for longer.",
      phrases: ["Marlow", "Ann Reed", "Heating costs", "not in summary"],
      notes: { Marlow: "A town whose council is closing two pools.", "Ann Reed": "The leader of Marlow council." },
    });
    const steps: string[] = [];
    const r = await summariseLocally(article, "One paragraph. Bold the key words.", { fetchFn, onStep: (s) => steps.push(s) });
    expect(r.summary_md).toBe("**Marlow** council voted on Tuesday to close two of its five pools. **Heating costs** have doubled since 2022. Council leader **Ann Reed** says the others will open for longer.");
    expect(r.terms).toEqual([
      { term: "Marlow", note: "A town whose council is closing two pools." },
      { term: "Ann Reed", note: "The leader of Marlow council." },
      { term: "Heating costs", note: "A thing." },
    ]);
    expect(locateQuotes([article.text], r.highlights)).toHaveLength(r.highlights.length);
    expect(r.highlights.length).toBe(3);
    expect(r.model).toContain("this laptop");
    expect(steps).toContain("Checked 3 of 3 sentences");
    // The owner's context paragraph reaches the drafting step.
    expect(seen[0].messages[1].content).toContain("Bold the key words.");
  });

  it("repairs a sentence the checker finds wrong, and drops one it can't repair", async () => {
    const { fetchFn } = fakeLmStudio({
      draft: "Marlow council voted to close two of its five pools. Swimming clubs say Ann Reed will resign. Heating costs have tripled.",
      wrong: { "Swimming clubs say Ann Reed will resign.": "Ann Reed will resign", "Heating costs have tripled.": "tripled" },
      fixes: { "Swimming clubs say Ann Reed will resign.": "Swimming clubs say children will miss lessons.", "Heating costs have tripled.": "Heating costs have tripled." },
      phrases: ["Marlow"],
    });
    const r = await summariseLocally(article, "", { fetchFn });
    expect(r.summary_md).toBe("**Marlow** council voted to close two of its five pools. Swimming clubs say children will miss lessons.");
  });

  it("ignores a complaint that can't point at wrong words in the sentence", async () => {
    const { fetchFn } = fakeLmStudio({ draft: "Marlow council voted to close two pools.", wrong: { "Marlow council voted to close two pools.": "on Tuesday" } });
    const r = await summariseLocally(article, "", { fetchFn });
    expect(r.summary_md).toBe("**Marlow** council voted to close two pools.");
  });

  it("explains clearly when LM Studio isn't running", async () => {
    const fetchFn = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    await expect(summariseLocally(article, "", { fetchFn })).rejects.toThrow("LM Studio isn't running");
    expect(await checkLocal("http://127.0.0.1:1234", "qwen", fetchFn)).toContain("isn't answering");
  });
});

describe("ensureLoaded", () => {
  const lmStudio = (loaded: number[]) => {
    const calls: string[] = [];
    const fetchFn = (async (url: string, init?: any) => {
      calls.push(url.replace("http://lm", "") + (init?.body ? " " + init.body : ""));
      if (url.endsWith("/api/v1/models")) {
        return new Response(JSON.stringify({ models: [{ key: LOCAL_MODEL, loaded_instances: loaded.map((c, n) => ({ id: `q${n}`, config: { context_length: c } })) }] }));
      }
      return new Response("{}");
    }) as unknown as typeof fetch;
    return { fetchFn, calls };
  };

  it("leaves the model alone when it is already loaded at the right size", async () => {
    const { fetchFn, calls } = lmStudio([LOCAL_CONTEXT]);
    await ensureLoaded("http://lm", LOCAL_MODEL, fetchFn, () => {});
    expect(calls).toEqual(["/api/v1/models"]);
  });

  it("reloads a model loaded too big for the graphics card, and loads one that isn't loaded", async () => {
    const steps: string[] = [];
    const big = lmStudio([8192]);
    await ensureLoaded("http://lm", LOCAL_MODEL, big.fetchFn, (s) => steps.push(s));
    expect(big.calls[1]).toBe('/api/v1/models/unload {"instance_id":"q0"}');
    expect(JSON.parse(big.calls[2].split(" ").slice(1).join(" "))).toMatchObject({ model: LOCAL_MODEL, context_length: LOCAL_CONTEXT, flash_attention: true });
    expect(steps).toEqual(["Loading Qwen in LM Studio"]);
    const none = lmStudio([]);
    await ensureLoaded("http://lm", LOCAL_MODEL, none.fetchFn, () => {});
    expect(none.calls[1]).toContain("/api/v1/models/load");
  });

  it("unloads the model after a summary when Collider loaded it, but not when it was already loaded", async () => {
    const run = async (loaded: number[]) => {
      const calls: string[] = [];
      let instances = loaded;
      const fetchFn = (async (url: string, init?: any) => {
        calls.push(url.replace("http://lm", ""));
        if (url.endsWith("/api/v1/models")) {
          return new Response(JSON.stringify({ models: [{ key: LOCAL_MODEL, loaded_instances: instances.map((c, n) => ({ id: `q${n}`, config: { context_length: c } })) }] }));
        }
        if (url.endsWith("/load")) { instances = [LOCAL_CONTEXT]; return new Response("{}"); }
        if (url.endsWith("/unload")) return new Response("{}");
        const q: string = JSON.parse(init.body).messages[1].content;
        const reply = q.includes("Sentence to check:") ? "CORRECT: yes\nWRONG WORDS: none" : q.includes("Pick the 4") ? "Marlow" : "Marlow closed two pools on Tuesday.";
        return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }));
      }) as unknown as typeof fetch;
      await summariseLocally({ url: "u", title: "t", text: "Marlow closed two pools on Tuesday." }, "", { url: "http://lm", fetchFn });
      return calls;
    };
    expect((await run([])).filter((c) => c.endsWith("load"))).toEqual(["/api/v1/models/load", "/api/v1/models/unload"]);
    expect((await run([LOCAL_CONTEXT])).filter((c) => c.endsWith("load"))).toEqual([]);
  });
});

describe("length and wording fixes", () => {
  it("keeps to the owner's sentence limit", async () => {
    const { keepSentences, maxSentences } = await import("../extension/src/local.ts");
    expect(maxSentences("One short paragraph of 3 to 5 sentences.")).toBe(5);
    expect(maxSentences("Use at most 2 sentences.")).toBe(2);
    expect(maxSentences("Five bullet points.")).toBe(99);
    expect(keepSentences("The council met on Monday. It voted to close two pools. Clubs are unhappy about it.", 2)).toBe("The council met on Monday. It voted to close two pools.");
  });

  it("matches the article's 'almost' and never bolds part of a number", () => {
    expect(checkNumbers("Its value is over $1.6 trillion.", "a stock market value of almost $1.6tn").text).toBe("Its value is almost $1.6 trillion.");
    expect(boldPhrases("Frauds worth 480.21bn rupees and $26 trillion.", ["21bn rupees", "26 trillion"])).toBe("Frauds worth 480.21bn rupees and $26 trillion.");
  });
});
