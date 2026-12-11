import type { NoteRecord } from "./types.ts";

const TRACKING = /^(utm_.*|fbclid|gclid|mc_cid|mc_eid)$/i;

export function normaliseUrl(url: string): string {
  const u = new URL(url);
  u.hash = "";
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING.test(key)) u.searchParams.delete(key);
  }
  return u.toString().replace(/\?$/, "");
}

export async function urlHash(url: string): Promise<string> {
  const bytes = new TextEncoder().encode(normaliseUrl(url));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function noteFilename(
  title: string,
  savedAt: string,
  taken: (name: string) => boolean | Promise<boolean>,
): Promise<string> {
  const stripped = title
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/[:/\\?*"<>|#^\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // Cut by code points, not UTF-16 units, so an emoji is never split.
  const clean = Array.from(stripped).slice(0, 120).join("").trim() || "Untitled";
  const base = `${savedAt.slice(0, 10)} - ${clean}`;
  let name = `${base}.md`;
  for (let n = 2; await taken(name); n++) name = `${base} (${n}).md`;
  return name;
}

const yaml = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export function renderNote(note: NoteRecord, category = ""): string {
  const context = note.context_used.trim()
    ? note.context_used.trim().split("\n").map((l) => `> ${l}`).join("\n")
    : "> (none)";
  return [
    "---",
    `title: ${yaml(note.title)}`,
    `url: ${note.url}`,
    `url_hash: ${note.url_hash}`,
    `source: ${yaml(note.source)}`,
    `author: ${yaml(note.author)}`,
    `published: ${yaml(note.published_at)}`,
    `saved: ${note.saved_at}`,
    `device: ${note.device}`,
    `model: ${note.model}`,
    ...(category ? [`category: ${yaml(category)}`] : []),
    `tags: [news${category ? ", " + categoryTag(category) : ""}]`,
    "---",
    "",
    `# ${note.title}`,
    "",
    note.summary_md.trim(),
    "",
    `[Read the original](${note.url})`,
    "",
    "> [!note]- Context used",
    context,
    "",
  ].join("\n");
}

/** A safe folder name for a category; reuses an existing one that differs only in case. */
export function cleanCategory(raw: string, existing: string[] = []): string {
  const first = raw.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const name = first
    .replace(/[*_`"“”‘’]/g, "")
    .replace(/^(category|answer)\s*:\s*/i, "")
    .replace(/[\\/:?*<>|#^\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "")
    .slice(0, 40)
    .trim();
  if (!name) return "";
  const same = existing.find((c) => c.toLowerCase() === name.toLowerCase());
  if (same) return same;
  return name.replace(/(^|\s)([a-z])/g, (_m, s, c) => s + c.toUpperCase());
}

/** The Obsidian tag for a category, e.g. "Conflict & Security" -> conflict-security. */
export function categoryTag(category: string): string {
  return category.toLowerCase().replace(/&/g, " ").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
}
