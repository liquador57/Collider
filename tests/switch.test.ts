import { describe, it, expect, afterEach } from "vitest";
import { checkSwitch, SWITCH_URL, autoRunAllowed } from "../extension/src/switch.ts";
import { startSwitchServer } from "../desktop/switch-server.mjs";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("checkSwitch (is the desktop switch on?)", () => {
  it("is on when the local switch answers {on:true}", async () => {
    let url = "";
    const fn = (async (u: RequestInfo | URL) => { url = String(u); return json({ on: true, app: "collider" }); }) as typeof fetch;
    expect(await checkSwitch(fn)).toBe(true);
    expect(url).toBe(SWITCH_URL);
  });

  it("is off when nothing is listening", async () => {
    const fn = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
    expect(await checkSwitch(fn)).toBe(false);
  });

  it("is off when something else answers on that port", async () => {
    expect(await checkSwitch((async () => json({ hello: "world" })) as typeof fetch)).toBe(false);
    expect(await checkSwitch((async () => new Response("<html>", { status: 200 })) as typeof fetch)).toBe(false);
  });
});

describe("autoRunAllowed", () => {
  it("needs both the desktop switch on and auto-summary on", () => {
    expect(autoRunAllowed(true, true)).toBe(true);
    expect(autoRunAllowed(true, false)).toBe(false);
    expect(autoRunAllowed(false, true)).toBe(false);
  });
});

describe("desktop switch server", () => {
  let stop: (() => Promise<void>) | undefined;
  afterEach(async () => { await stop?.(); stop = undefined; });

  it("answers /status with on:true and nothing else", async () => {
    const srv = await startSwitchServer(0);
    stop = srv.close;
    const base = `http://127.0.0.1:${srv.port}`;
    expect(await (await fetch(`${base}/status`)).json()).toEqual({ on: true, app: "collider" });
    expect((await fetch(`${base}/other`)).status).toBe(404);
  });

  it("is reachable through checkSwitch", async () => {
    const srv = await startSwitchServer(0);
    stop = srv.close;
    const fn = ((u: RequestInfo | URL, init?: RequestInit) =>
      fetch(String(u).replace(":27150", `:${srv.port}`), init)) as typeof fetch;
    expect(await checkSwitch(fn)).toBe(true);
  });
});
