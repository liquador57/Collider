import { FIXED_INSTRUCTION, HIGHLIGHT_GUIDE, MAX_ARTICLE_CHARS, OUTPUT_GUIDE } from "./config.ts";
import type { Article } from "./types.ts";

export function buildPrompt(
  article: Article,
  context: string,
  maxChars: number = MAX_ARTICLE_CHARS,
): { system: string; user: string } {
  const ctx = context.trim();
  const system = [
    FIXED_INSTRUCTION,
    OUTPUT_GUIDE,
    HIGHLIGHT_GUIDE,
    ctx ? `The owner's instructions for how to summarise:\n${ctx}` : "",
  ].filter(Boolean).join("\n\n");

  const text = article.text.length > maxChars
    ? article.text.slice(0, maxChars) + "[…truncated]"
    : article.text;

  const meta = [
    `Title: ${article.title}`,
    article.source ? `Source: ${article.source}` : "",
    article.author ? `Author: ${article.author}` : "",
    article.published_at ? `Published: ${article.published_at}` : "",
    `URL: ${article.url}`,
  ].filter(Boolean).join("\n");

  return { system, user: `${meta}\n\nArticle:\n${text}` };
}
