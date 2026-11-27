// Runs inside the iPhone Shortcut's "Run JavaScript on Web Page" step, in Safari.
// Built (with Readability) into the script served at <backend>/extract.js.
import { extractArticle } from "../extension/src/extract.ts";

export function run(doc, url, done) {
  try {
    const article = extractArticle(doc, url);
    done(JSON.stringify(article ?? { error: "Couldn't find an article here" }));
  } catch (e) {
    done(JSON.stringify({ error: "Couldn't read this page: " + (e && e.message) }));
  }
}

// Shortcuts provides a global `completion` function for returning a result.
if (typeof completion === "function") {
  // eslint-disable-next-line no-undef
  run(document, location.href, completion);
}
