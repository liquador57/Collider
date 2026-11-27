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
  const done: string[] = [];
  let error: string | undefined;
  for (const note of notes) {
    try {
      const name = await noteFilename(note.title, note.saved_at, (n) => vault.exists(`${folder}/${n}`));
      await vault.put(`${folder}/${name}`, renderNote(note));
      done.push(note.id!);
    } catch (e) {
      error = (e as Error).message;
      break;
    }
  }
  if (done.length) await api.markSynced(done);
  return { written: done.length, pending: notes.length - done.length, ...(error ? { error } : {}) };
}
