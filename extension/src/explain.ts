// Rules for the "Explain" chip that appears beside a selected word or phrase.

export const MAX_TERM_WORDS = 8;
const MAX_TERM_CHARS = 120;
const MAX_SENTENCE = 400;

/** The term to explain, or null when no chip should show (too long, empty, or inside an editable field). */
export function chipTerm(selected: string, anchor: Element | null): string | null {
  const term = selected.replace(/\s+/g, " ").trim();
  if (!term || term.length > MAX_TERM_CHARS) return null;
  if (term.split(" ").length > MAX_TERM_WORDS) return null;
  if (anchor?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) return null;
  return term;
}

/** The sentence in `text` that contains [start, start + len), at most 400 characters. */
export function sentenceAround(text: string, start: number, len: number): string {
  const end = start + len;
  let from = start;
  while (from > 0 && !/[.!?]\s/.test(text.slice(from - 2, from))) from--;
  let to = end;
  while (to < text.length && !/[.!?]/.test(text[to - 1] ?? "")) to++;
  let s = text.slice(from, to);
  if (s.length > MAX_SENTENCE) {
    const mid = start - from + len / 2;
    const a = Math.max(0, Math.min(s.length - MAX_SENTENCE, Math.round(mid - MAX_SENTENCE / 2)));
    s = s.slice(a, a + MAX_SENTENCE);
  }
  return s.replace(/\s+/g, " ").trim();
}

const QUESTION_START = /^(who|whom|whose|what|when|where|why|how|which|is|are|was|were|do|does|did|can|could|should|would|will|has|have|had|explain|tell|describe|compare|summari[sz]e|list)\b/i;

/** A question for the article (answered from it), rather than a word or phrase to explain. */
export function isQuestion(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return false;
  return t.endsWith("?") || QUESTION_START.test(t) || t.split(" ").length > MAX_TERM_WORDS;
}
