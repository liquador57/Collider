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

export function renderNote(note: NoteRecord): string {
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
    "tags: [news]",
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
