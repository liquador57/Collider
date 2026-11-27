import { urlHash } from "../../supabase/functions/_shared/note.ts";
import type { Article, SummaryResult } from "../../supabase/functions/_shared/types.ts";

export interface StorageArea {
  get(key: string): Promise<Record<string, any>>;
  set(items: Record<string, any>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface CacheEntry {
  article: Article;
  result: SummaryResult;
  saved?: boolean;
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
