// Registered only while auto-summary is allowed (desktop switch on + auto-summary ticked).
// It just tells the background a page has loaded; the reader itself is injected on demand.
import { ext } from "./ext.ts";

if (window.top === window) {
  setTimeout(() => ext.runtime.sendMessage({ type: "page-loaded" }).catch(() => {}), 1500);
}
