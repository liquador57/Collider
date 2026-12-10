import { HIGHLIGHT_MARKER, TERMS_MARKER } from "./config.ts";
import type { KeyTerm } from "./types.ts";

const MIN = 15;
const MAX = 300;
// The model chooses how many fit the article; this is only a safety cap.
const KEEP = 12;
const JUNK = /^(```+\w*|-{3,}|\*{3,})$/;

/** Split the model's reply into the summary and the key passages it quoted from the article. */
export function splitHighlights(raw: string): { summary: string; highlights: string[] } {
  const lines = raw.split(/\r?\n/);
  const at = lines.findIndex((l) => l.toUpperCase().includes(HIGHLIGHT_MARKER));
  if (at < 0) return { summary: raw.trim(), highlights: [] };

  const before = lines.slice(0, at);
  while (before.length && (!before[before.length - 1].trim() || JUNK.test(before[before.length - 1].trim()))) before.pop();

  const highlights: string[] = [];
  for (const line of lines.slice(at + 1)) {
    const clean = line.trim()
      .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
      .replace(/^\*\*|\*\*$/g, "")
      .replace(/^["“”'‘’]+|["“”'‘’]+$/g, "")
      .trim();
    if (!clean || JUNK.test(clean) || clean.length < MIN || clean.length > MAX) continue;
    if (!highlights.includes(clean)) highlights.push(clean);
    if (highlights.length === KEEP) break;
  }
  return { summary: before.join("\n").trim(), highlights };
}

const MAX_TERMS = 10;

/** Take the key-terms section off the end of the reply. `rest` is everything before it. */
export function splitTerms(raw: string): { rest: string; terms: KeyTerm[] } {
  const lines = raw.split(/\r?\n/);
  const at = lines.findIndex((l) => l.toUpperCase().includes(TERMS_MARKER));
  if (at < 0) return { rest: raw, terms: [] };
  const before = lines.slice(0, at);
  while (before.length && (!before[before.length - 1].trim() || JUNK.test(before[before.length - 1].trim()))) before.pop();
  const terms: KeyTerm[] = [];
  for (const line of lines.slice(at + 1)) {
    const m = line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "").match(/^(.+?)\s*::\s*(.+)$/);
    if (!m) continue;
    const term = m[1].replace(/\*\*|__|`/g, "").replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").trim();
    const note = m[2].replace(/\*\*/g, "").trim();
    if (!term || term.length > 80 || !note) continue;
    if (terms.some((t) => t.term.toLowerCase() === term.toLowerCase())) continue;
    terms.push({ term, note: note.slice(0, 300) });
    if (terms.length === MAX_TERMS) break;
  }
  return { rest: before.join("\n"), terms };
}
