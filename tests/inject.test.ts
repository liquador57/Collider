import { describe, it, expect } from "vitest";
import { AUTORUN_ID, ensureContent, setAutoRunScript } from "../extension/src/inject.ts";

describe("ensureContent (load the article reader only when it's needed)", () => {
  it("injects content.js into the tab on Brave", async () => {
    const calls: any[] = [];
    const ext = { scripting: { executeScript: async (o: any) => { calls.push(o); return []; } } };
    await ensureContent(ext, "chrome", 7);
    expect(calls).toEqual([{ target: { tabId: 7 }, files: ["content.js"] }]);
  });

  it("injects content.js into the tab on Firefox", async () => {
    const calls: any[] = [];
    const ext = { tabs: { executeScript: async (id: number, o: any) => { calls.push([id, o]); return []; } } };
    await ensureContent(ext, "firefox", 3);
    expect(calls).toEqual([[3, { file: "content.js" }]]);
  });

  it("explains when the page can't be read", async () => {
    const ext = { scripting: { executeScript: async () => { throw new Error("Cannot access contents of url"); } } };
    await expect(ensureContent(ext, "chrome", 1)).rejects.toThrow(/Couldn't read this page/);
  });
});

function fakeScripting(registered: string[] = []) {
  const ids = new Set(registered);
  const log: string[] = [];
  return {
    ids, log,
    async getRegisteredContentScripts(f?: { ids?: string[] }) {
      return [...ids].filter((i) => !f?.ids || f.ids.includes(i)).map((id) => ({ id }));
    },
    async registerContentScripts(list: any[]) {
      for (const s of list) { ids.add(s.id); log.push("register " + s.js.join()); }
    },
    async unregisterContentScripts(f: { ids: string[] }) {
      for (const i of f.ids) ids.delete(i); log.push("unregister");
    },
  };
}

describe("setAutoRunScript (the page-load hook exists only while auto-summary is allowed)", () => {
  it("registers the small autorun script when wanted", async () => {
    const s = fakeScripting();
    await setAutoRunScript(s, true);
    expect(s.ids.has(AUTORUN_ID)).toBe(true);
    expect(s.log).toEqual(["register autorun.js"]);
  });

  it("removes it when not wanted", async () => {
    const s = fakeScripting([AUTORUN_ID]);
    await setAutoRunScript(s, false);
    expect(s.ids.has(AUTORUN_ID)).toBe(false);
  });

  it("does nothing when it's already in the wanted state", async () => {
    const on = fakeScripting([AUTORUN_ID]);
    await setAutoRunScript(on, true);
    const off = fakeScripting();
    await setAutoRunScript(off, false);
    expect([...on.log, ...off.log]).toEqual([]);
  });

  it("is a no-op where dynamic scripts aren't available", async () => {
    await expect(setAutoRunScript(undefined, true)).resolves.toBeUndefined();
  });
});
