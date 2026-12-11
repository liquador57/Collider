/** Talks to Obsidian's "Local REST API" community plugin running on this laptop. */
export interface Vault {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  put(path: string, markdown: string): Promise<void>;
  /** Entries in a folder (not recursive); sub-folders end with "/". */
  list?(folder: string): Promise<string[]>;
}

export function obsidianClient(baseUrl: string, key: string, fetchFn: typeof fetch = fetch.bind(globalThis)): Vault {
  const base = baseUrl.replace(/\/+$/, "");
  const url = (path: string) => `${base}/vault/${path.split("/").map(encodeURIComponent).join("/")}`;

  async function call(path: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await fetchFn(url(path), { ...init, headers: { authorization: `Bearer ${key}`, ...(init.headers ?? {}) } });
    } catch {
      throw new Error("Obsidian isn't reachable. Is Obsidian open with the Local REST API plugin on?");
    }
    if (res.status === 401 || res.status === 403) throw new Error("Obsidian rejected the API key. Check it in Collider settings.");
    return res;
  }

  return {
    async exists(path) {
      const res = await call(path, { method: "GET" });
      if (res.status === 404) return false;
      if (res.ok) return true;
      throw new Error(`Obsidian error ${res.status}`);
    },
    async read(path) {
      const res = await call(path, { method: "GET", headers: { accept: "text/markdown" } });
      if (!res.ok) throw new Error(`Obsidian error ${res.status}`);
      return await res.text();
    },
    async list(folder) {
      const res = await call(folder.replace(/\/?$/, "/"), { method: "GET", headers: { accept: "application/json" } });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`Obsidian error ${res.status}`);
      const body = await res.json().catch(() => ({}));
      return Array.isArray(body?.files) ? body.files.map(String) : [];
    },
    async put(path, markdown) {
      const res = await call(path, { method: "PUT", headers: { "content-type": "text/markdown" }, body: markdown });
      if (!res.ok) throw new Error(`Obsidian couldn't save the note (error ${res.status})`);
    },
  };
}
