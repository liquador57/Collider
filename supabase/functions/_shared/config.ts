// All model IDs live here. Override at deploy time with GEMINI_MODEL / GROQ_MODEL secrets.
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

export const MAX_ARTICLE_CHARS = 60000;
// Groq's free tier allows far fewer tokens per minute than Gemini, so the fallback gets a shorter article.
export const GROQ_MAX_ARTICLE_CHARS = 20000;
export const TIMEOUT_MS = 45000;

export const FIXED_INSTRUCTION =
  "Summarise only what the article says; don't add facts; if something is unclear, say so.";

export const OUTPUT_GUIDE =
  "Reply in Markdown. By default, start with a one-line takeaway in bold, then the summary. " +
  "The owner's instructions below take priority over this default: if they set a format, length or style " +
  "(for example one paragraph), follow them exactly and drop the bold takeaway. " +
  "Never repeat a point, including restating the takeaway in the summary.";

// Key passages: after the summary the model lists the article's most important sentences,
// copied word for word, so the extension can highlight them on the page.
export const HIGHLIGHT_MARKER = "===KEY PASSAGES===";
export const HIGHLIGHT_GUIDE =
  `After the summary, write a line containing only ${HIGHLIGHT_MARKER}, then the 3 to 6 most important ` +
  "sentences or phrases from the article, one per line, copied exactly word for word from the article text " +
  "(no changes, no quotation marks, no commentary). This section is separate from the summary: the owner's " +
  "format instructions apply only to the summary, and the summary must not mention this section.";

// Word explanations: a short, plain-English meaning of one word or phrase from the article.
export const EXPLAIN_MAX_WORDS = 60;
export const EXPLAIN_GUIDE =
  `Explain the word or phrase for a general reader in plain English, in at most ${EXPLAIN_MAX_WORDS} words, as Markdown with no heading. ` +
  "First say what it means in general. Then, if a sentence from the article is given, say what it means there. " +
  "If it is a name (a person, place or organisation), say who or what it is, and say so when you are not sure. " +
  "Never invent facts; if you don't know, say so briefly.";
