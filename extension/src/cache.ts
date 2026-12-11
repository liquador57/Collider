import { urlHash } from "../../supabase/functions/_shared/note.ts";
import type { Article, ExplainResult, SummaryResult } from "../../supabase/functions/_shared/types.ts";

export interface StorageArea {
  get(key: string): Promise<Record<string, any>>;
  set(items: Record<string, any>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface CacheEntry {
  article: Article;
  result: SummaryResult;
  saved?: boolean;
  /** The reader's own notes on the article. */
  thoughts?: string;
  at?: number;
}

const MAX = 200;
const INDEX = "cache:index";

/** Per-URL summary cache, so reopening an article doesn't spend free quota. Article text is not kept. */
export function summaryCache(area: StorageArea, clock: () => number = Date.now) {
  return {
    async get(url: string): Promise<CacheEntry | null> {
      const key = "cache:" + (await urlHash(url));
      return (await area.get(key))[key] ?? null;
    },
    async put(url: string, entry: CacheEntry): Promise<void> {
      const hash = await urlHash(url);
      const index: string[] = ((await area.get(INDEX))[INDEX] ?? []).filter((h: string) => h !== hash);
      index.push(hash);
      const evicted = index.splice(0, Math.max(0, index.length - MAX));
      await area.set({
        ["cache:" + hash]: { ...entry, article: { ...entry.article, text: "" }, at: clock() },
        [INDEX]: index,
      });
      if (evicted.length) await area.remove(evicted.map((h) => "cache:" + h));
    },
  };
}

const EX_MAX = 300;
const EX_INDEX = "explain:index";

/** Word explanations per (term, article), so looking a word up again spends no quota. */
export function explainCache(area: StorageArea, max: number = EX_MAX) {
  const keyOf = async (term: string, url: string) =>
    (await urlHash(url)) + ":" + encodeURIComponent(term.replace(/\s+/g, " ").trim().toLowerCase());
  return {
    async get(term: string, url: string): Promise<ExplainResult | null> {
      const key = "explain:" + (await keyOf(term, url));
      return (await area.get(key))[key] ?? null;
    },
    async put(term: string, url: string, result: ExplainResult): Promise<void> {
      const k = await keyOf(term, url);
      const index: string[] = ((await area.get(EX_INDEX))[EX_INDEX] ?? []).filter((h: string) => h !== k);
      index.push(k);
      const evicted = index.splice(0, Math.max(0, index.length - max));
      await area.set({ ["explain:" + k]: result, [EX_INDEX]: index });
      if (evicted.length) await area.remove(evicted.map((h) => "explain:" + h));
    },
  };
}
