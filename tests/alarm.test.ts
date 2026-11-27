import { describe, it, expect } from "vitest";
import { ensureAlarm } from "../extension/src/alarm.ts";

function fakeAlarms(existing: string[] = []) {
  const created: string[] = [];
  return {
    created,
    get: async (name: string) => (existing.includes(name) ? { name } : undefined),
    create: (name: string, _info: { periodInMinutes: number }) => { created.push(name); },
  };
}

describe("ensureAlarm", () => {
  it("creates the sync alarm when it doesn't exist", async () => {
    const a = fakeAlarms();
    await ensureAlarm(a, "collider-sync", 15);
    expect(a.created).toEqual(["collider-sync"]);
  });

  it("leaves an existing alarm alone so its 15-minute timer isn't reset on every wake", async () => {
    const a = fakeAlarms(["collider-sync"]);
    await ensureAlarm(a, "collider-sync", 15);
    expect(a.created).toEqual([]);
  });
});
