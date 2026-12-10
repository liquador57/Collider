import { DEFAULT_GEMINI_MODEL, DEFAULT_GROQ_MODEL, GROQ_MAX_ARTICLE_CHARS, TIMEOUT_MS } from "./config.ts";
import { buildPrompt } from "./prompt.ts";
import { splitHighlights } from "./highlights.ts";
import type { Article, SummaryResult } from "./types.ts";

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

export async function summarise(
  article: Article,
  context: string,
  env: LlmEnv,
  fetchFn: typeof fetch = fetch,
): Promise<SummaryResult> {
  const { system, user } = buildPrompt(article, context);
  const geminiModel = env.geminiModel || DEFAULT_GEMINI_MODEL;
  const groqModel = env.groqModel || DEFAULT_GROQ_MODEL;
  let geminiLimited = false;

  try {
    const text = await call(
      fetchFn,
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
      { "x-goog-api-key": env.geminiKey },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }] },
      (j) => j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join(""),
      "Gemini",
    );
    const { summary, highlights } = splitHighlights(text);
    return { summary_md: summary, model: geminiModel, fell_back: false, highlights };
  } catch (e) {
    if (!(e instanceof Retryable)) throw e;
    geminiLimited = e.limited;
    if (!env.groqKey) throw new LlmError(e.message, e.limited ? 429 : 503, e.limited);
  }

  try {
    const short = buildPrompt(article, context, GROQ_MAX_ARTICLE_CHARS);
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
    const { summary, highlights } = splitHighlights(text);
    return { summary_md: summary, model: groqModel, fell_back: true, highlights };
  } catch (e) {
    if (!(e instanceof Retryable)) throw e;
    const limited = e.limited || geminiLimited;
    throw new LlmError(limited ? "Free limits reached" : e.message, limited ? 429 : 503, limited);
  }
}
