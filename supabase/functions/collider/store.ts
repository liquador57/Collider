import type { NoteRecord } from "../_shared/types.ts";

export interface Store {
  getSettings(): Promise<{ context_paragraph: string }>;
  putSettings(ctx: string): Promise<void>;
  findByHash(hash: string): Promise<NoteRecord | null>;
  insertNote(note: NoteRecord): Promise<NoteRecord>;
  updateNote(id: string, patch: Partial<NoteRecord>): Promise<NoteRecord>;
  listUnsynced(): Promise<NoteRecord[]>;
  markSynced(ids: string[]): Promise<void>;
  ping(): Promise<void>;
}

/** Store backed by Supabase's PostgREST API, using the service-role key. */
export function restStore(supabaseUrl: string, serviceKey: string, fetchFn: typeof fetch = fetch): Store {
  const base = `${supabaseUrl}/rest/v1`;
  const headers = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    "content-type": "application/json",
    prefer: "return=representation",
  };
  async function rest(path: string, init: RequestInit = {}): Promise<any> {
    const res = await fetchFn(base + path, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
    const text = await res.text();
    if (!res.ok) throw new Error(`Database error ${res.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  return {
    async getSettings() {
      const rows = await rest("/settings?id=eq.1&select=context_paragraph");
      return { context_paragraph: rows?.[0]?.context_paragraph ?? "" };
    },
    async putSettings(ctx) {
      await rest("/settings?on_conflict=id", {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ id: 1, context_paragraph: ctx, updated_at: new Date().toISOString() }),
      });
    },
    async findByHash(hash) {
      const rows = await rest(`/notes?url_hash=eq.${encodeURIComponent(hash)}&limit=1`);
      return rows?.[0] ?? null;
    },
    async insertNote(note) {
      const rows = await rest("/notes", { method: "POST", body: JSON.stringify(note) });
      return rows[0];
    },
    async updateNote(id, patch) {
      const rows = await rest(`/notes?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
      return rows[0];
    },
    async listUnsynced() {
      return await rest("/notes?synced_to_obsidian_at=is.null&order=saved_at.asc&limit=100");
    },
    async markSynced(ids) {
      if (!ids.length) return;
      const list = ids.map((i) => `"${i}"`).join(",");
      await rest(`/notes?id=in.(${encodeURIComponent(list)})`, {
        method: "PATCH",
        headers: { prefer: "return=minimal" },
        body: JSON.stringify({ synced_to_obsidian_at: new Date().toISOString() }),
      });
    },
    async ping() {
      await rest("/settings?id=eq.1&select=id");
    },
  };
}
