import { cleanCategory, noteFilename, renderNote } from "../../supabase/functions/_shared/note.ts";
import type { NoteRecord } from "../../supabase/functions/_shared/types.ts";
import type { Vault } from "./obsidian.ts";

export interface SyncApi {
  listUnsynced(): Promise<NoteRecord[]>;
  markSynced(ids: string[]): Promise<unknown>;
}

export interface SyncResult {
  written: number;
  pending: number;
  error?: string;
}

/** Writes saved notes into the vault once each. Never overwrites a file. */
/** Picks a note's category, given the category folders that already exist. */
export type Categoriser = (note: NoteRecord, existing: string[]) => Promise<string>;

async function subFolders(vault: Vault, folder: string): Promise<string[]> {
  return ((await vault.list?.(folder)) ?? []).filter((e) => e.endsWith("/")).map((e) => e.slice(0, -1)).sort();
}

export async function syncOnce(api: SyncApi, vault: Vault, folder: string, categorise?: Categoriser): Promise<SyncResult> {
  const notes = await api.listUnsynced();
  let written = 0;
  let error: string | undefined;
  for (const note of notes) {
    try {
      // If a file with this note's url_hash is already there (an earlier run wrote it but
      // couldn't mark it synced), reuse that name and skip the write.
      // Sort into News/<Category>. If that fails (offline, free limit), the note still goes into News itself.
      let category = "";
      if (categorise) {
        try {
          const existing = await subFolders(vault, folder);
          category = cleanCategory(await categorise(note, existing), existing);
        } catch { category = ""; }
      }
      const dir = category ? `${folder}/${category}` : folder;
      let alreadyThere = false;
      const name = await noteFilename(note.title, note.saved_at, async (n) => {
        const path = `${dir}/${n}`;
        if (!(await vault.exists(path))) return false;
        if ((await vault.read(path)).includes(`url_hash: ${note.url_hash}\n`)) {
          alreadyThere = true;
          return false;
        }
        return true;
      });
      if (!alreadyThere) await vault.put(`${dir}/${name}`, renderNote(note, category));
      // Mark straight away: a later failure must not cause this note to be written twice.
      await api.markSynced([note.id!]);
      written++;
    } catch (e) {
      error = (e as Error).message;
      break;
    }
  }
  return { written, pending: notes.length - written, ...(error ? { error } : {}) };
}

const THOUGHTS = /\n## My thoughts\n[\s\S]*?(?=\n\[Read the original\]|$)/;

/** Put (or replace, or remove) the My thoughts section of a note that is already in the vault. */
export function withThoughts(markdown: string, thoughts: string): string {
  const base = markdown.replace(THOUGHTS, "");
  const t = thoughts.trim();
  if (!t) return base;
  const section = `## My thoughts\n\n${t}\n\n`;
  const at = base.indexOf("[Read the original]");
  return at < 0 ? `${base.trimEnd()}\n\n${section}` : base.slice(0, at) + section + base.slice(at);
}

/** Find the note for this article in the vault and update its thoughts. Returns false if it isn't there. */
export async function updateThoughtsInVault(vault: Vault, folder: string, urlHash: string, thoughts: string): Promise<boolean> {
  // Look in News and in each category folder inside it.
  const entries = (await vault.list?.(folder)) ?? [];
  const paths = entries.filter((e) => e.endsWith(".md")).map((e) => `${folder}/${e}`);
  for (const sub of entries.filter((e) => e.endsWith("/"))) {
    for (const e of (await vault.list?.(`${folder}/${sub.slice(0, -1)}`)) ?? []) if (e.endsWith(".md")) paths.push(`${folder}/${sub}${e}`);
  }
  for (const path of paths) {
    const md = await vault.read(path);
    if (!md.includes(`url_hash: ${urlHash}\n`)) continue;
    const next = withThoughts(md, thoughts);
    if (next !== md) await vault.put(path, next);
    return true;
  }
  return false;
}
