// The laptop's desktop on/off switch. "On" means the small Collider switch process
// (started by the desktop shortcut) is answering on this local port. It is never
// started with Windows, so after a restart Collider is off until the shortcut is clicked.
export const SWITCH_URL = "http://127.0.0.1:27150/status";

export async function checkSwitch(fetchFn: typeof fetch = fetch.bind(globalThis)): Promise<boolean> {
  try {
    const res = await fetchFn(SWITCH_URL, { signal: AbortSignal.timeout(800), cache: "no-store" });
    if (!res.ok) return false;
    const body = await res.json();
    return body?.on === true && body?.app === "collider";
  } catch {
    return false;
  }
}

/** Auto-summary runs only when Collider is switched on AND auto-summary is ticked in settings. */
export function autoRunAllowed(switchOn: boolean, autoRun: boolean): boolean {
  return switchOn && autoRun;
}
