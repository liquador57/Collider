// Collider's article reader (Readability, ~90 KB) is loaded into a page only when you ask for a
// summary, instead of into every page you open. The tiny auto-summary hook is registered only
// while the desktop switch is on and auto-summary is ticked.

export const AUTORUN_ID = "collider-autorun";

export async function ensureContent(ext: any, target: "chrome" | "firefox", tabId: number): Promise<void> {
  try {
    if (target === "chrome") await ext.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    else await ext.tabs.executeScript(tabId, { file: "content.js" });
  } catch {
    throw new Error("Couldn't read this page. Reload it and try again.");
  }
}

export async function setAutoRunScript(scripting: any, wanted: boolean): Promise<void> {
  if (!scripting?.registerContentScripts) return;
  const have = (await scripting.getRegisteredContentScripts({ ids: [AUTORUN_ID] })).length > 0;
  if (wanted && !have) {
    await scripting.registerContentScripts([{
      id: AUTORUN_ID,
      matches: ["http://*/*", "https://*/*"],
      js: ["autorun.js"],
      runAt: "document_idle",
      allFrames: false,
      persistAcrossSessions: false,
    }]);
  } else if (!wanted && have) {
    await scripting.unregisterContentScripts({ ids: [AUTORUN_ID] });
  }
}
