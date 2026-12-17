// Collider's desktop on/off switch, in plain Node (no PowerShell, no VBScript).
//
// What it does, in full:
//   - Asks http://127.0.0.1:27150/status whether the switch is already on.
//   - If ON  -> POSTs /stop, which asks the switch process to close itself.
//   - If OFF -> starts the switch process (node switch-server.mjs) in the
//               background and waits for it to answer.
// It only ever talks to this laptop (127.0.0.1) and only touches Collider's own
// switch process. Nothing is added to Windows startup; a restart leaves it off.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PORT = 27150;
const BASE = `http://127.0.0.1:${PORT}`;
const here = dirname(fileURLToPath(import.meta.url));
const server = join(here, "switch-server.mjs");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function isOn() {
  try {
    const res = await fetch(`${BASE}/status`, { signal: AbortSignal.timeout(800), cache: "no-store" });
    if (!res.ok) return false;
    const body = await res.json();
    return body?.on === true && body?.app === "collider";
  } catch {
    return false;
  }
}

async function turnOff() {
  try {
    await fetch(`${BASE}/stop`, { method: "POST", signal: AbortSignal.timeout(1500) });
  } catch {
    // If it is already gone, there is nothing to stop.
  }
  for (let i = 0; i < 20 && (await isOn()); i++) await sleep(100);
}

async function turnOn() {
  // Run the switch server in the background. It keeps running after this window
  // closes; it is a normal detached Node process, not a hidden one.
  const child = spawn(process.execPath, [server], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  for (let i = 0; i < 30 && !(await isOn()); i++) await sleep(100);
  return isOn();
}

async function main() {
  if (await isOn()) {
    await turnOff();
    console.log("\n  Collider is now OFF.");
    console.log("  Alt+Shift+S and auto-summary are paused until you turn it on again.\n");
  } else {
    const ok = await turnOn();
    if (ok) {
      console.log("\n  Collider is now ON.");
      console.log("  Open a news article and press Alt+Shift+S to summarise it.\n");
    } else {
      console.log("\n  Could not start Collider.");
      console.log("  Make sure Node.js is installed (nodejs.org), then try again.\n");
    }
  }
  // Leave the message on screen long enough to read before the window closes.
  await sleep(2500);
}

main();
