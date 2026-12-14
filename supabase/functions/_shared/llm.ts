import { ASK_MAX_WORDS, DEFAULT_GEMINI_MODEL, DEFAULT_GROQ_MODEL, GROQ_MAX_ARTICLE_CHARS, SECTIONS_MIN_CHARS, TIMEOUT_MS } from "./config.ts";
import { buildAskPrompt, buildCategoryPrompt, buildExplainPrompt, buildPrompt, buildSectionsPrompt, capWords } from "./prompt.ts";
import { splitHighlights, splitTerms } from "./highlights.ts";
import { cleanCategory } from "./note.ts";
import type { Article, AskInput, AskResult, CategoriseInput, CategoriseResult, ExplainInput, ExplainResult, SummaryResult } from "./types.ts";

export interface LlmEnv {
  geminiKey: string;
  groqKey: string;
  geminiModel?: string;
  groqModel?: string;
}

export class LlmError extends Error {
  constructor(message: string, public status: number, public limitReached = false) {
    super(message);
    this.name = "LlmError";
  }
}

/** Errors that should move us on to the next provider. */
class Retryable extends Error {
  constructor(message: string, public limited: boolean) { super(message); }
}

async function call(
  fetchFn: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  pick: (json: any) => string | undefined,
  provider: string,
): Promise<string> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new Retryable(`${provider} unreachable or timed out: ${(e as Error).message}`, false);
  }
  const raw = await res.text();
  // 413 is Groq's answer when a request exceeds its free per-minute token allowance.
  if (res.status === 429 || res.status === 413 || raw.includes("RESOURCE_EXHAUSTED")) {
    throw new Retryable(`${provider} free limit reached`, true);
  }
  if (res.status >= 500) throw new Retryable(`${provider} error ${res.status}`, false);
  let json: any = {};
  try { json = JSON.parse(raw); } catch { /* keep {} */ }
  if (!res.ok) {
    throw new LlmError(`${provider} error ${res.status}: ${json?.error?.message ?? raw.slice(0, 200)}`, res.status);
  }
  const text = pick(json)?.trim();
  if (!text) throw new LlmError(`${provider} returned an empty summary (the article may have been blocked)`, 502);
  return text;
}

type Prompt = { system: string; user: string };

/** Gemini first, then Groq. `prompt(short)` builds the prompt; short = the smaller Groq version. */
async function runChain(
  prompt: (short: boolean) => Prompt,
  env: LlmEnv,
  fetchFn: typeof fetch,
): Promise<{ text: string; model: string; fell_back: boolean }> {
  const geminiModel = env.geminiModel || DEFAULT_GEMINI_MODEL;
  const groqModel = env.groqModel || DEFAULT_GROQ_MODEL;
  let geminiLimited = false;

  try {
    const { system, user } = prompt(false);
    const text = await call(
      fetchFn,
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
      { "x-goog-api-key": env.geminiKey },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }] },
      (j) => j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join(""),
      "Gemini",
    );
    return { text, model: geminiModel, fell_back: false };
  } catch (e) {
    if (!(e instanceof Retryable)) throw e;
    geminiLimited = e.limited;
    if (!env.groqKey) throw new LlmError(e.message, e.limited ? 429 : 503, e.limited);
  }

  try {
    const short = prompt(true);
    const text = await call(
      fetchFn,
      "https://api.groq.com/openai/v1/chat/completions",
      { authorization: `Bearer ${env.groqKey}` },
      {
        model: groqModel,
        messages: [{ role: "system", content: short.system }, { role: "user", content: short.user }],
        reasoning_effort: "low",
        include_reasoning: false,
      },
      (j) => j?.choices?.[0]?.message?.content,
      "Groq",
    );
    return { text, model: groqModel, fell_back: true };
  } catch (e) {
    if (!(e instanceof Retryable)) throw e;
    const limited = e.limited || geminiLimited;
    throw new LlmError(limited ? "Free limits reached" : e.message, limited ? 429 : 503, limited);
  }
}

export async function summarise(
  article: Article,
  context: string,
  env: LlmEnv,
  fetchFn: typeof fetch = fetch,
): Promise<SummaryResult> {
  const r = await runChain(
    (short) => (short ? buildPrompt(article, context, GROQ_MAX_ARTICLE_CHARS) : buildPrompt(article, context)),
    env,
    fetchFn,
  );
  let { rest, terms } = splitTerms(r.text);
  let { summary, highlights } = splitHighlights(rest);
  if (!highlights.length && summary && article.text.length >= SECTIONS_MIN_CHARS) {
    try {
      const again = await runChain(
        (short) => buildSectionsPrompt(article, summary, short ? GROQ_MAX_ARTICLE_CHARS : undefined),
        env,
        fetchFn,
      );
      const extra = splitTerms(again.text);
      highlights = splitHighlights(extra.rest).highlights;
      if (!terms.length) terms = extra.terms;
    } catch { /* the summary is still good without them */ }
  }
  return { summary_md: summary, model: r.model, fell_back: r.fell_back, highlights, terms };
}

/** A short explanation of one word or phrase. Only the term, its sentence, the title and url are sent. */
export async function explain(input: ExplainInput, env: LlmEnv, fetchFn: typeof fetch = fetch): Promise<ExplainResult> {
  const p = buildExplainPrompt(input);
  const r = await runChain(() => p, env, fetchFn);
  return { term: input.term, explanation_md: capWords(r.text), model: r.model, fell_back: r.fell_back };
}

/** Pick the category folder for a saved note: an existing one if it fits, otherwise a new one. */
export async function categorise(input: CategoriseInput, env: LlmEnv, fetchFn: typeof fetch = fetch): Promise<CategoriseResult> {
  const p = buildCategoryPrompt(input);
  const r = await runChain(() => p, env, fetchFn);
  const category = cleanCategory(r.text, input.categories);
  if (!category) throw new LlmError("The model didn't name a category", 502);
  return { category, model: r.model, is_new: !input.categories.includes(category) };
}

/** Answer a question about the article. */
export async function ask(input: AskInput, env: LlmEnv, fetchFn: typeof fetch = fetch): Promise<AskResult> {
  const r = await runChain((short) => buildAskPrompt(input, short ? GROQ_MAX_ARTICLE_CHARS : undefined), env, fetchFn);
  return { question: input.question, answer_md: capWords(r.text, ASK_MAX_WORDS + 20), model: r.model, fell_back: r.fell_back };
}
