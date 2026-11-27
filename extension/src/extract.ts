import { isProbablyReaderable, Readability } from "@mozilla/readability";
import type { Article } from "../../supabase/functions/_shared/types.ts";

/** Reads the article from the page as the owner sees it (logged in, past paywalls). */
export function extractArticle(doc: Document, url: string): Article | null {
  if (!isProbablyReaderable(doc)) return null;
  const parsed = new Readability(doc.cloneNode(true) as Document).parse();
  const text = parsed?.textContent?.replace(/\n{3,}/g, "\n\n").trim();
  if (!parsed || !text || text.length < 200) return null;
  const host = new URL(url).hostname.replace(/^www\./, "");
  return {
    url,
    title: (parsed.title || doc.title || "Untitled").trim(),
    text,
    source: (parsed.siteName || host).trim(),
    author: parsed.byline?.trim() || "",
    published_at: parsed.publishedTime?.trim() || "",
  };
}
