import { HIGHLIGHT_MARKER } from "./config.ts";

const MIN = 15;
const MAX = 300;
const KEEP = 6;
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
