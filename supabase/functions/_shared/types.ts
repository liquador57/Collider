export type Device = "laptop" | "iphone" | "tablet";

export interface Article {
  url: string;
  title: string;
  text: string;
  source?: string;
  author?: string;
  published_at?: string;
}

export interface SummaryResult {
  summary_md: string;
  model: string;
  fell_back: boolean;
  /** Key passages copied word for word from the article, for highlighting on the page. */
  highlights?: string[];
  /** Terms in the summary worth underlining, with a short note on their place in the story. */
  terms?: KeyTerm[];
}

export interface NoteRecord {
  id?: string;
  url: string;
  url_hash: string;
  title: string;
  source: string;
  author: string;
  published_at: string;
  summary_md: string;
  context_used: string;
  model: string;
  device: Device;
  saved_at: string;
  synced_to_obsidian_at: string | null;
}

/** What /explain sends the model: never the article text. */
export interface ExplainInput {
  term: string;
  /** The sentence the term appears in (at most 400 characters), or "" for a typed lookup. */
  sentence: string;
  title: string;
  url: string;
}

export interface ExplainResult {
  term: string;
  explanation_md: string;
  model: string;
  fell_back: boolean;
}

export interface KeyTerm {
  term: string;
  note: string;
}

export interface CategoriseInput {
  title: string;
  summary_md: string;
  /** Category folders that already exist in the vault. */
  categories: string[];
}

export interface CategoriseResult {
  category: string;
  model: string;
  /** True when the model created a category that wasn't in the list. */
  is_new: boolean;
}

/** A question about the article. The article text is sent, like for a summary. */
export interface AskInput {
  question: string;
  title: string;
  url: string;
  text: string;
}

export interface AskResult {
  question: string;
  answer_md: string;
  model: string;
  fell_back: boolean;
}
