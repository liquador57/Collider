// Summarising on the laptop itself, with a small model in LM Studio (Qwen 4B).
// A small model can't follow the one long prompt Gemini gets, so the same job is split into short steps,
// and plain code does what code does better: copying quotes, bolding, and checking names and numbers.
import type { Article, KeyTerm, SummaryResult } from "../../supabase/functions/_shared/types.ts";

export const LOCAL_URL = "http://127.0.0.1:1234";
export const LOCAL_MODEL = "qwen3-vl-4b-instruct";

/** Page furniture that sometimes ends up in the article text. */
const JUNK = /enable JavaScript|supports HTML5 video|^Image:|Image: .*(IMAGO|Getty|AFP|Reuters|AP|dpa|picture alliance)|^♦|Subscribe here|Download the .* app|originally published in/i;
const ABBREV = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sir|St|Sen|Rep|Gov|Gen|Lt|Col|Sgt|No|vs|Jr|Sr|Inc|Ltd|Co|Corp|approx|Jan|Feb|Aug|Sept|Oct|Nov|Dec)|\b[A-Z](?:\.[A-Z])*)\.$/;

/** The article's sentences, each copied exactly as it appears. Pages often glue paragraphs together ("ended.Then"). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    let start = 0;
    const push = (end: number) => {
      const s = line.slice(start, end).trim();
      start = end;
      if (s.length >= 15 && !JUNK.test(s) && !out.includes(s)) out.push(s);
    };
    const re = /[.!?…]+(["”’')\]]*)/g;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      let end = m.index + m[0].length;
      const piece = line.slice(start, end);
      // A straight quote glued between two sentences may open the next one: `ended."They said`.
      if (m[1].endsWith('"') && (piece.split('"').length - 1) % 2 === 1) end--;
      const next = line.slice(end);
      if (!/^\s*["“‘'(]?[A-Z0-9“]/.test(next) || /^[0-9]/.test(next)) continue;
      if (ABBREV.test(line.slice(start, m.index + 1))) continue;
      push(end);
    }
    push(line.length);
  }
  return out;
}

// ---------- finding the article lines behind a sentence ----------

const keywords = (s: string) =>
  (s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.,%-]*/gu) ?? [])
    .map((w) => w.replace(/[.,]+$/, "").replace(/(?<=.{4})(ing|ed|es|s)$/, ""))
    .filter((w) => w.length > 2 || /\d/.test(w));

/** Article lines most like `query`, best first. Rare shared words (names, numbers) count most. */
export function findLines(lines: string[], query: string, count: number): number[] {
  const sets = lines.map((s) => new Set(keywords(s)));
  const q = [...new Set(keywords(query))].map((w) => ({ w, n: sets.filter((d) => d.has(w)).length })).filter((x) => x.n);
  return sets
    .map((d, i) => ({ i, score: q.reduce((sum, x) => sum + (d.has(x.w) ? Math.log(1 + lines.length / x.n) : 0), 0) / Math.max(1, d.size) ** 0.25 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.i);
}

/** The matching lines with the line before each, in article order, so "he said" keeps its speaker. */
function evidence(lines: string[], query: string, count = 5): string {
  const at = new Set(findLines(lines, query, count).flatMap((i) => (i ? [i - 1, i] : [i])));
  return [...at].sort((a, b) => a - b).map((i) => lines[i]).join("\n");
}

/** The most sentences the owner's instructions allow ("3 to 5 sentences" → 5); 5 if they don't say. */
export function maxSentences(style: string): number {
  const m = style.match(/(\d+)\s*(?:to|-|–|or)\s*(\d+)\s+sentences/i) ?? style.match(/(?:at most|up to|no more than)\s+(\d+)\s+sentences/i);
  return m ? Number(m[2] ?? m[1]) : /bullet|list|points/i.test(style) ? 99 : 5;
}

/** Keep the first `max` sentences of a one-paragraph summary. The method puts the most important first. */
export function keepSentences(text: string, max: number): string {
  if (/\n\s*\n|^\s*[-*•]/m.test(text.trim())) return text; // a format with paragraphs or bullets is left alone
  const all = splitSentences(text);
  if (all.length <= max) return text;
  const cut = text.indexOf(all[max - 1]) + all[max - 1].length;
  return text.slice(0, cut);
}

/** A bare list of names and numbers ("Dario Amodei, Anthropic, G20 summit, 10%"), which small models sometimes add. */
export function isKeywordList(s: string): boolean {
  const parts = s.replace(/[.!?]$/, "").split(/,\s*/);
  const words = s.split(/\s+/);
  // Real sentences have plenty of ordinary lower-case words; a list of names hardly any.
  return parts.length >= 3 && parts.every((p) => p.trim().split(/\s+/).length <= 4) &&
    words.filter((w) => /^[a-z]/.test(w)).length <= words.length / 4;
}

/** Drop a sentence that mostly repeats an earlier one, and any bare list of key words. */
export function dropRepeats(text: string): string {
  const kept: Set<string>[] = [];
  let out = text;
  for (const s of splitSentences(text)) {
    if (isKeywordList(s)) { out = out.replace(s, ""); continue; }
    const words = new Set(keywords(s));
    const repeat = kept.some((k) => [...words].filter((w) => k.has(w)).length >= 0.6 * Math.min(words.size, k.size));
    if (repeat && words.size) out = out.replace(s, "");
    else kept.push(words);
  }
  return out;
}

// ---------- numbers ----------

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const toNumber = (s: string) => parseFloat(s.replace(/,/g, ""));

/** Corrects "over 6,500" when the article says 6,495, and lists numbers the article doesn't have at all. */
export function checkNumbers(sentence: string, article: string): { text: string; unknown: string[] } {
  const known = (article.match(NUMBER) ?? []).map(toNumber);
  const unknown: string[] = [];
  const text = sentence.replace(
    /\b(?:(over|more than|above|at least|nearly|almost|under|just under|fewer than|less than)\s+)?([£$€]?)(\d[\d,]*(?:\.\d+)?)/gi,
    (all, word: string | undefined, sign: string, num: string) => {
      const n = toNumber(num);
      if (known.includes(n)) {
        // The number is right, but check the word before it: "over $1.6tn" when the article says "almost $1.6tn".
        if (!word) return all;
        const before = (w: string) => new RegExp(`\\b(?:${w})\\s+[£$€]?${escapeRe(num)}`, "i").test(article);
        const says = /over|more|above|least/i.test(word) ? "more" : "less";
        if (says === "more" && before("almost|nearly|just under|under|less than|fewer than") && !before("over|more than|above|at least")) return `almost ${sign}${num}`;
        if (says === "less" && before("over|more than|above|at least") && !before("almost|nearly|just under|under|less than|fewer than")) return `more than ${sign}${num}`;
        return all;
      }
      const near = known.filter((k) => Math.abs(k - n) <= n * 0.05).sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
      if (near === undefined || n < 20) { unknown.push(num); return all; }
      if (!word) return all;
      const says = /over|more|above|least/i.test(word) ? "more" : "less";
      if (says === "more" && near < n) return `nearly ${sign}${num}`;
      if (says === "less" && near > n) return `more than ${sign}${num}`;
      return all;
    },
  );
  return { text, unknown };
}

// ---------- the prompts ----------

const EDITOR =
  "You are a careful news editor writing for a general reader. You use only what the article says, " +
  "and you never change its facts, its numbers or who said what.";

const METHOD = `What to write:
1. First sentence: the main news. Say who did what, where and when. If the article describes a trend and not one event, say what is changing and the main reason.
2. Then the cause or background the reader needs, and the one or two strongest facts about the whole story, with their numbers.
3. Then what the most important people or organisations say or want. Give each their role, and make clear it is their view.
Rules:
- Leave out side stories, minor names and one person's small example.
- Keep the article's level of certainty: a fear, a rumour, a request or a plan is not a fact.
- Say one thing caused another only if the article says so.
- Don't add a conclusion, a comment or an open question of your own. Say that something is unclear only if the article itself says it is undecided, disputed or unknown.
- Use short, simple sentences with no dashes and no semicolons.`;

const EXAMPLE = `An example of the style, about a different story:
The city council in Marlow voted on Tuesday to close two of its five public swimming pools in March to save £1.2m a year. Heating costs have doubled since 2022, and the two pools need repairs the council says it cannot afford. About 4,000 people use them each week, including children from 12 schools. Swimming clubs say children will miss out on lessons, but council leader Ann Reed says the other three pools will open for longer.`;

const NOTE = `Explain "TERM" to someone who has never heard of it: first who or what it is, then its part in this story. One simple sentence of 10 to 25 words, using only the text above. Start with "A", "An" or "The".
Examples for other stories:
Ann Reed :: The leader of Marlow council, who defended its decision to close two swimming pools.
heat pump :: A device that warms a home using heat from outside air, which the new law requires in new houses.
Reply with only the sentence for "TERM", without the term and the "::".`;

const CHECKER =
  "You check sentences from a news summary against the article. Be strict about who said or did something, numbers, places, " +
  "dates, causes, how many people or places something applies to, and whether something is a fact or only a fear, claim or plan. " +
  "Simpler wording, rounding and leaving things out are fine.";

// ---------- talking to LM Studio ----------

type Message = { role: "system" | "user" | "assistant"; content: string };

export class LocalError extends Error {}

export interface LocalOptions {
  url?: string;
  model?: string;
  fetchFn?: typeof fetch;
  /** Called with a short status, e.g. "Checking sentence 2 of 4". */
  onStep?: (text: string) => void;
}

const TIMEOUT_MS = 180000;

type Chat = (messages: Message[], maxTokens: number, temperature?: number) => Promise<string>;

function client(o: LocalOptions): Chat {
  const fetchFn = o.fetchFn ?? fetch.bind(globalThis);
  return async (messages, maxTokens, temperature = 0) => {
    let res: Response;
    try {
      res = await fetchFn((o.url || LOCAL_URL) + "/v1/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: o.model || LOCAL_MODEL,
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      const why = (e as Error).name === "TimeoutError" ? "The local model took too long to answer." : "LM Studio isn't running.";
      throw new LocalError(why, { cause: e });
    }
    const json: any = await res.json().catch(() => ({}));
    const text = json?.choices?.[0]?.message?.content?.trim();
    if (!res.ok || !text) throw new LocalError(`LM Studio error: ${json?.error?.message ?? json?.error ?? res.status}`);
    return text;
  };
}

/**
 * How much text the model holds at once. The laptop's graphics card has 4 GB: at 8,192 tokens the model's working memory
 * spills into system memory and reading a prompt becomes about 50 times slower, so Collider loads it at 6,144.
 */
export const LOCAL_CONTEXT = 6144;

async function listModel(url: string, model: string, fetchFn: typeof fetch) {
  const res = await fetchFn(url + "/api/v1/models", { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return undefined;
  const all: any[] = (await res.json())?.models ?? [];
  return { found: all.find((m) => m.key === model) };
}

/** Is LM Studio answering, with the model downloaded? Returns what's wrong, or "" if it's ready. */
export async function checkLocal(url = LOCAL_URL, model = LOCAL_MODEL, fetchFn: typeof fetch = fetch.bind(globalThis)): Promise<string> {
  try {
    const list = await listModel(url, model, fetchFn);
    if (!list) return "LM Studio is too old to manage the model. Update LM Studio.";
    return list.found ? "" : `LM Studio doesn't have ${model}. Download it in LM Studio first.`;
  } catch {
    return "LM Studio isn't answering. Open it and start its server.";
  }
}

/** Load the model at the size that fits the graphics card, unless it already is. Returns true if it loaded it. */
export async function ensureLoaded(url: string, model: string, fetchFn: typeof fetch, step: (s: string) => void): Promise<boolean> {
  let list;
  try { list = await listModel(url, model, fetchFn); } catch (e) { throw new LocalError("LM Studio isn't running.", { cause: e }); }
  if (!list) return false; // an older LM Studio: use whatever is loaded
  if (!list.found) throw new LocalError(`LM Studio doesn't have ${model}. Download it in LM Studio first.`);
  const instances: any[] = list.found.loaded_instances ?? [];
  if (instances.some((i) => i.config?.context_length === LOCAL_CONTEXT)) return false;
  step("Loading Qwen in LM Studio");
  const post = (path: string, body: unknown) => fetchFn(url + path, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000),
  });
  for (const i of instances) await post("/api/v1/models/unload", { instance_id: i.id });
  const res = await post("/api/v1/models/load", { model, context_length: LOCAL_CONTEXT, flash_attention: true, offload_kv_cache_to_gpu: true });
  if (!res.ok) throw new LocalError(`LM Studio couldn't load ${model}.`);
  return true;
}

/**
 * LM Studio keeps a copy of every prompt in memory, about 1.3 GB more per summary, until the laptop runs out of RAM
 * and everything slows to a crawl. So once no summary is running, Collider unloads the model it loaded.
 * Loading it again takes about 6 seconds.
 */
let running = 0;
let loadedByCollider = false;

async function release(url: string, model: string, fetchFn: typeof fetch): Promise<void> {
  if (--running > 0 || !loadedByCollider) return;
  loadedByCollider = false;
  try {
    const list = await listModel(url, model, fetchFn);
    for (const i of list?.found?.loaded_instances ?? []) {
      await fetchFn(url + "/api/v1/models/unload", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instance_id: i.id }), signal: AbortSignal.timeout(30000),
      });
    }
  } catch { /* LM Studio may already be closed */ }
}

// ---------- the steps ----------

/** Check one sentence and repair it if needed. Returns null if it still isn't right after `repairs` tries. */
async function correct(chat: Chat, lines: string[], article: string, sentence: string, about = sentence, repairs = 2): Promise<string | null> {
  let text = sentence;
  for (let attempt = 0; ; attempt++) {
    const numbers = checkNumbers(text, article);
    text = numbers.text;
    const proof = evidence(lines, attempt ? text : about);
    const check = await checkSentence(chat, proof, text);
    const wrong = check.wrong;
    if (!wrong && !numbers.unknown.length) return text;
    if (attempt === repairs) return null;
    const mistake = [wrong ? `"${wrong}": ${check.problem}` : "", ...numbers.unknown.map((x) => `the number ${x} (not in the article)`)].filter(Boolean).join(" and ");
    text = tidy(await chat([
      { role: "system", content: EDITOR },
      {
        role: "user",
        content: `Lines from the article:\n${proof}\n\nThis sentence has a mistake:\n${text}\n\nThe mistake: ${mistake}\n\n` +
          "Correct or cut the wrong words and keep the rest as it is. Keep it short and simple, no longer than before. " +
          "Don't mention the mistake, the article or the summary. Reply with only the corrected sentence.",
      },
    ], 200));
  }
}

/**
 * Ask the model whether the article lines support a sentence. Plain labelled lines, not a JSON form: with a JSON form
 * the model sometimes stalled for minutes while copying a quote. The short reasons come first so it thinks before judging.
 */
export async function checkSentence(chat: Chat, proof: string, text: string): Promise<{ wrong: string; problem: string }> {
  const reply = await chat([
    { role: "system", content: CHECKER },
    {
      role: "user",
      content: `Lines from the article:\n${proof}\n\nSentence to check:\n${text}\n\nAnswer in exactly these four lines:\n` +
        "EVIDENCE: the article words the sentence is based on, at most 25 words\n" +
        "PROBLEM: what the sentence gets wrong, in at most 15 words, or none. Leaving something out is not wrong.\n" +
        "CORRECT: yes if the article lines support the whole sentence, no if any part is wrong or missing from them\n" +
        "WRONG WORDS: the exact words in the sentence that are wrong, copied from it, or none",
    },
  ], 160);
  const field = (name: string) => reply.match(new RegExp(`^\\W*${name}\\W*:\\s*(.*)$`, "im"))?.[1].trim().replace(/^["“]|["”]$/g, "") ?? "";
  const correct = !/^no\b/i.test(field("CORRECT"));
  const words = field("WRONG WORDS");
  // A complaint that can't point at the wrong words in the sentence is nitpicking, so it is ignored.
  const wrong = !correct && words.length > 1 && !/^none\b/i.test(words) && plain(text).includes(plain(words)) ? words : "";
  return { wrong, problem: field("PROBLEM") };
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** About 4,000 tokens: leaves room for the instructions and the reply in the 6,144-token context. */
const MAX_CHARS = 15000;

const tidy = (s: string) =>
  s.replace(/\*\*/g, "").replace(/\s*[—–]\s+|\s+[—–]\s*/g, ", ").replace(/,\s*,/g, ",").replace(/^(summary:?)\s*/i, "").trim();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Bold the first mention of each phrase. */
export function boldPhrases(summary: string, phrases: string[]): string {
  let out = summary;
  for (const p of [...phrases].sort((a, b) => b.length - a.length)) {
    // Whole words only, and never part of a number or amount ("480.21bn", "$26 trillion").
    const re = new RegExp(`(?<![\\p{L}\\p{N}*$£€]|\\d[.,])${escapeRe(p)}(?![\\p{L}\\p{N}*]|[.,]\\d)`, "u");
    const m = re.exec(out);
    // Skip a phrase that falls inside one that is already bold.
    if (!m || (out.slice(0, m.index).split("**").length - 1) % 2 === 1) continue;
    out = out.slice(0, m.index) + `**${p}**` + out.slice(m.index + p.length);
  }
  return out;
}

export async function summariseLocally(article: Article, context: string, o: LocalOptions = {}): Promise<SummaryResult> {
  const url = o.url || LOCAL_URL;
  const model = o.model || LOCAL_MODEL;
  const fetchFn = o.fetchFn ?? fetch.bind(globalThis);
  running++;
  try {
    if (await ensureLoaded(url, model, fetchFn, o.onStep ?? (() => {}))) loadedByCollider = true;
    return await summariseLoaded(article, context, o);
  } finally {
    await release(url, model, fetchFn);
  }
}

async function summariseLoaded(article: Article, context: string, o: LocalOptions): Promise<SummaryResult> {
  const chat = client(o);
  const step = o.onStep ?? (() => {});
  const lines = splitSentences(article.text.slice(0, MAX_CHARS));
  const body = lines.join("\n");
  const numbersFrom = `${article.title}\n${body}\n${article.published_at ?? ""}`;

  // 1. Draft the summary from the whole article.
  step("Writing the summary");
  const style = context.trim();
  let draft = tidy(await chat([
    { role: "system", content: EDITOR },
    {
      role: "user",
      content: [
        `Title: ${article.title}${article.published_at ? `\nPublished: ${article.published_at.slice(0, 10)}` : ""}`,
        `Article:\n${body}\n\n(End of article.)`,
        "Write a summary of this article.",
        METHOD,
        style ? `The reader's own instructions for length and format. Follow them, but write plain text with no bold, and don't list key words: bold and key words are added later.\n${style}` : "Write one paragraph of 3 to 5 sentences.",
        EXAMPLE,
        "Reply with only the summary.",
      ].join("\n\n"),
    },
  ], 700, 0.2));

  // 2. Check every sentence against the article lines it came from; correct it, or drop it if it can't be put right.
  // LM Studio runs several requests at once at almost the speed of one, so the sentences are checked side by side.
  const sentences = splitSentences(draft);
  let done = 0;
  step(`Checking ${sentences.length} sentences against the article`);
  const checked = await Promise.all(sentences.map(async (original) => {
    const text = await correct(chat, lines, numbersFrom, original);
    step(`Checked ${++done} of ${sentences.length} sentences`);
    return text;
  }));
  sentences.forEach((original, n) => {
    // The first sentence carries the news, so it stays even if the checker isn't happy with it.
    draft = draft.replace(original, () => checked[n] ?? (n === 0 ? original : ""));
  });
  draft = keepSentences(dropRepeats(draft), maxSentences(style)).replace(/[ \t]{2,}/g, " ").trim();

  // 3. Pick the key words.
  step("Explaining the key terms");
  const picked = (await chat([
    { role: "system", content: EDITOR },
    {
      role: "user",
      content: `Summary:\n${draft}\n\nPick the 4 to 6 words or short phrases a reader most needs to follow this story: the main people, places and ` +
        "organisations by name, the main event or subject, any difficult term, and the one most important number. Copy each exactly as it is written in the summary, " +
        "1 to 5 words each. Use names and things, not verbs or vague words like \"officials\" or \"experts\". For a person, give only the name. " +
        "Reply with one per line and nothing else.",
    },
  ], 80)).split("\n").map((p) => p.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^["“*]+|["”*.,]+$/g, "").trim());
  const phrases = [...new Set(picked)].filter((p) => p.length > 1 && p.split(/\s+/).length <= 7 && draft.includes(p)).slice(0, 6);

  // 4. Explain each one, and check the explanation like any other sentence (side by side, as above).
  const notes = await Promise.all(phrases.filter((p) => !/\d/.test(p)).map(async (term) => {
    const note = tidy(await chat([
      { role: "system", content: EDITOR },
      {
        role: "user",
        content: `Summary of the story:\n${draft}\n\nMore lines from the article:\n${evidence(lines, term, 4)}\n\n${NOTE.replaceAll("TERM", term)}`,
      },
    ], 80));
    // A note that still fails after one repair is dropped: the term stays bold in the summary.
    const ok = note && await correct(chat, lines, numbersFrom, note, `${term} ${note}`, 1);
    return ok ? { term, note: ok } : null;
  }));
  const terms: KeyTerm[] = notes.filter((t): t is KeyTerm => !!t);

  // 5. The key points are the article's own lines behind each sentence, so they are always exact quotes.
  const highlights: string[] = [];
  for (const s of splitSentences(draft)) {
    const line = findLines(lines, s, 3).map((i) => lines[i]).find((l) => !highlights.includes(l) && l !== article.title && l.length >= 40);
    if (line) highlights.push(line);
  }

  const wantsBold = !style || /bold|\*\*/i.test(style);
  return { summary_md: wantsBold ? boldPhrases(draft, phrases).replace(/\*\* \*\*/g, " ") : draft, model: `${o.model || LOCAL_MODEL} (this laptop)`, fell_back: false, highlights, terms };
}
