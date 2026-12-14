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
  `After the summary, write a line containing only ${HIGHLIGHT_MARKER}, then the most important ` +
  "sentences or phrases from the article, one per line. Choose how many the article really has: 1 or 2 for a short " +
  "or simple piece, up to 10 for a long one, and never pad the list. Copy each one exactly word for word from the article text " +
  "(no changes, no quotation marks, no commentary). This section is separate from the summary: the owner's " +
  "format instructions apply only to the summary, and the summary must not mention this section.";

// Word explanations: a short, plain-English meaning of one word or phrase from the article.
export const EXPLAIN_MAX_WORDS = 60;
export const EXPLAIN_GUIDE =
  `Explain the word or phrase for a general reader in plain English, in at most ${EXPLAIN_MAX_WORDS} words, as Markdown with no heading. ` +
  "First say what it means in general. Then, if a sentence from the article is given, say what it means there. " +
  "If it is a name (a person, place or organisation), say who or what it is, and say so when you are not sure. " +
  "Never invent facts; if you don't know, say so briefly.";

// Key terms: words or phrases in the summary that the reader needs to understand it, each with a short note
// on why it matters in this story. The panel underlines them and shows the note on hover.
export const TERMS_MARKER = "===KEY TERMS===";
export const TERMS_GUIDE =
  `Last, write a line containing only ${TERMS_MARKER}, then the words or phrases in your summary that are essential ` +
  "for understanding it (names, places, organisations, jargon, earlier events), as many as the summary really needs: " +
  "none if it is self-explanatory, up to 8 for a dense one. One per line as: term :: note. Write each term exactly as " +
  "written in the summary. The note gives the article context in at most 30 words: who or what it is and why it matters " +
  "in this story, using only what the article says. This section, like the key passages, is not part of the summary.";

// The model sometimes drops both sections on a long article, so they are repeated after the article text.
export const SECTIONS_REMINDER =
  `Write the summary first. Then always add the two extra sections, ${HIGHLIGHT_MARKER} and ${TERMS_MARKER}, ` +
  "as described above, whatever format the summary uses.";
// If the key passages are still missing, one more request asks for just the two sections.
export const SECTIONS_GUIDE =
  "You are given a news article and a finished summary of it. Don't write the summary again: reply with only these two sections.";
// Below this length, an article without key passages is left as it is.
export const SECTIONS_MIN_CHARS = 500;

// Categories: each saved note goes into a News/<Category> folder in Obsidian.
export const CATEGORY_GUIDE =
  "You file news articles into categories. Reply with only the category name, nothing else. " +
  "Use one of the existing categories whenever one fits the article's main subject. Only if none fits, make up a new one: " +
  "a broad, reusable subject area of 1 to 3 words in Title Case (for example Politics, Conflict & Security, Economy, " +
  "Technology, Climate & Environment, Health, Science, Culture, Sport), never a specific event, person or place, " +
  "and never a near-duplicate of an existing category.";

// Questions about the article, asked in the panel.
export const ASK_MAX_WORDS = 120;
export const ASK_GUIDE =
  `Answer the reader's question about the news article below in plain English, in at most ${ASK_MAX_WORDS} words, as Markdown with no heading. ` +
  "Base the answer on the article and don't add facts it doesn't contain. If the article doesn't say, say so plainly; " +
  "then, only if it genuinely helps, add one or two sentences of widely known background starting with \"Background (not from the article):\". " +
  "If something is unclear or disputed in the article, say so.";
