// Finds the model's key passages in the page's text so they can be highlighted.
// Pure text matching (testable); the DOM side lives in content.ts.

export interface Pos { node: number; offset: number }
export interface Hit { quote: number; start: Pos; end: Pos }

const QUOTES: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', " ": " " };
const norm = (c: string) => (QUOTES[c] ?? c).toLowerCase();
const SKIP = /[\s"'`\u00ab\u00bb]/;

// Spacing and quotation marks are ignored completely: pages often drop or add spaces around links
// ("theUkraine war"), and the model tends to drop the quote marks around a speaker's words.
function normalise(s: string): string {
  let out = "";
  for (const ch of s) { const c = norm(ch); if (!SKIP.test(c)) out += c; }
  return out;
}

/** Each hit says where a quote starts and ends, as (text node index, character offset). */
export function locateQuotes(nodes: string[], quotes: string[]): Hit[] {
  let text = "";
  const map: Pos[] = [];
  nodes.forEach((s, node) => {
    for (let offset = 0; offset < s.length; offset++) {
      const c = norm(s[offset]);
      if (!SKIP.test(c)) { text += c; map.push({ node, offset }); }
    }
  });

  const hits: Hit[] = [];
  quotes.forEach((q, quote) => {
    const tries = [normalise(q), normalise(q).replace(/[.!?;:,]+$/, "")];
    for (const needle of tries) {
      if (needle.length < 8) continue;
      const i = text.indexOf(needle);
      if (i < 0) continue;
      const last = map[i + needle.length - 1];
      hits.push({ quote, start: map[i], end: { node: last.node, offset: last.offset + 1 } });
      break;
    }
  });
  return hits;
}
