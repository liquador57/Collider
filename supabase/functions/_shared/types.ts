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
