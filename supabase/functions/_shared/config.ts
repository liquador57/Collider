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
