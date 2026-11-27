import { noteFilename, renderNote } from "../../supabase/functions/_shared/note.ts";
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
export async function syncOnce(api: SyncApi, vault: Vault, folder: string): Promise<SyncResult> {
  const notes = await api.listUnsynced();
  let written = 0;
  let error: string | undefined;
  for (const note of notes) {
    try {
      // If a file with this note's url_hash is already there (an earlier run wrote it but
      // couldn't mark it synced), reuse that name and skip the write.
      let alreadyThere = false;
      const name = await noteFilename(note.title, note.saved_at, async (n) => {
        const path = `${folder}/${n}`;
        if (!(await vault.exists(path))) return false;
        if ((await vault.read(path)).includes(`url_hash: ${note.url_hash}\n`)) {
          alreadyThere = true;
          return false;
        }
        return true;
      });
      if (!alreadyThere) await vault.put(`${folder}/${name}`, renderNote(note));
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
