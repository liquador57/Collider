import { ASK_GUIDE, CATEGORY_GUIDE, EXPLAIN_GUIDE, EXPLAIN_MAX_WORDS, FIXED_INSTRUCTION, HIGHLIGHT_GUIDE, MAX_ARTICLE_CHARS, OUTPUT_GUIDE, SECTIONS_GUIDE, SECTIONS_REMINDER, TERMS_GUIDE } from "./config.ts";
import type { Article, AskInput, CategoriseInput, ExplainInput } from "./types.ts";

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
    TERMS_GUIDE,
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

  return { system, user: `${meta}\n\nArticle:\n${text}\n\n(End of article.)\n${SECTIONS_REMINDER}` };
}

/** Ask again for only the key passages and key terms, when the first reply left them out. */
export function buildSectionsPrompt(
  article: Article,
  summary: string,
  maxChars: number = MAX_ARTICLE_CHARS,
): { system: string; user: string } {
  const text = article.text.length > maxChars ? article.text.slice(0, maxChars) + "[…truncated]" : article.text;
  return {
    system: [SECTIONS_GUIDE, HIGHLIGHT_GUIDE, TERMS_GUIDE].join("\n\n"),
    user: `Title: ${article.title}\n\nArticle:\n${text}\n\n(End of article.)\n\nSummary:\n${summary}`,
  };
}

export function buildExplainPrompt(i: ExplainInput): { system: string; user: string } {
  const user = [
    `Word or phrase: ${i.term}`,
    i.sentence ? `Sentence from the article: ${i.sentence}` : "",
    i.title ? `Article title: ${i.title}` : "",
    `URL: ${i.url}`,
  ].filter(Boolean).join("\n");
  return { system: EXPLAIN_GUIDE, user };
}

/** Keep at most `max` words, in case the model runs long. */
export function capWords(text: string, max: number = EXPLAIN_MAX_WORDS): string {
  const words = text.trim().split(/\s+/);
  return words.length <= max ? text.trim() : words.slice(0, max).join(" ").replace(/[,;:]$/, "") + "…";
}

export function buildCategoryPrompt(i: CategoriseInput): { system: string; user: string } {
  const existing = i.categories.length ? i.categories.join("\n") : "(none yet)";
  return {
    system: CATEGORY_GUIDE,
    user: `Existing categories:\n${existing}\n\nArticle title: ${i.title}\n\nSummary:\n${i.summary_md.slice(0, 4000)}`,
  };
}

export function buildAskPrompt(i: AskInput, maxChars: number = MAX_ARTICLE_CHARS): { system: string; user: string } {
  const text = i.text.length > maxChars ? i.text.slice(0, maxChars) + "[…truncated]" : i.text;
  return { system: ASK_GUIDE, user: `Title: ${i.title}\nURL: ${i.url}\n\nArticle:\n${text}\n\nQuestion: ${i.question}` };
}
