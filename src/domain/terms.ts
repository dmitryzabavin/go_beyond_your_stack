/**
 * Phrase dictionary over free text: finds which graph entries (skills, roles)
 * a text mentions. Longest terms win, matches respect word boundaries and do
 * not overlap. Used by the non-LLM goal interpreter (D11).
 */

export interface TermEntry<K> {
  readonly key: K;
  readonly term: string;
}

export interface TermMatch<K> {
  readonly key: K;
  /** the dictionary term that matched */
  readonly term: string;
  /** span in the input text: [start, end) */
  readonly start: number;
  readonly end: number;
}

export type Span = readonly [start: number, end: number];

/**
 * Terms that are also everyday English words: they match only with the exact
 * spelling of the dictionary ("Go", "Next"), never in lower case ("go", "next").
 */
const EVERYDAY_WORDS = new Set([
  "go", "next", "nest", "node", "express", "shell", "design", "mobile", "analytics", "oracle",
  "lambda", "agile", "prompting", "rest", "api", "apis", "ai", "ml", "pip", "poetry", "flask",
  "spring", "swift", "rust", "dart", "pandas", "angular", "vite", "copilot", "json", "apt",
]);

const isWordChar = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}#+]/u.test(c);

function atBoundary(text: string, start: number, end: number): boolean {
  if (isWordChar(text[start - 1]) || isWordChar(text[end])) return false;
  // "node" must not match inside "node.js", but "React." at a sentence end is fine
  if (text[end] === "." && isWordChar(text[end + 1])) return false;
  if (text[start - 1] === "." && isWordChar(text[start - 2])) return false;
  return true;
}

const overlaps = (spans: readonly Span[], start: number, end: number) =>
  spans.some(([s, e]) => start < e && s < end);

interface Compiled<K> {
  key: K;
  term: string;
  needle: string;
  caseSensitive: boolean;
}

export class TermDictionary<K> {
  readonly #terms: Compiled<K>[];

  constructor(entries: Iterable<TermEntry<K>>) {
    const seen = new Set<string>();
    this.#terms = [];
    for (const { key, term } of entries) {
      const trimmed = term.trim();
      const caseSensitive = trimmed.length <= 2 || EVERYDAY_WORDS.has(trimmed.toLowerCase());
      const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
      const id = `${JSON.stringify(key)}\u0000${needle}`;
      if (trimmed.length === 0 || seen.has(id)) continue;
      seen.add(id);
      this.#terms.push({ key, term: trimmed, needle, caseSensitive });
    }
    this.#terms.sort((a, b) => b.needle.length - a.needle.length);
  }

  /** All non-overlapping matches, in text order. `taken` spans are skipped (already claimed). */
  match(text: string, taken: readonly Span[] = []): TermMatch<K>[] {
    const lower = text.toLowerCase();
    const claimed: Span[] = [...taken];
    const found: TermMatch<K>[] = [];
    for (const t of this.#terms) {
      const haystack = t.caseSensitive ? text : lower;
      for (let i = haystack.indexOf(t.needle); i !== -1; i = haystack.indexOf(t.needle, i + 1)) {
        const end = i + t.needle.length;
        if (!atBoundary(text, i, end) || overlaps(claimed, i, end)) continue;
        claimed.push([i, end]);
        found.push({ key: t.key, term: text.slice(i, end), start: i, end });
      }
    }
    return found.sort((a, b) => a.start - b.start);
  }
}
