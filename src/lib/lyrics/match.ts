import { foldForSearch } from '@/lib/search';
import type { LyricLine } from './parse';

/**
 * Folds lyric text like titles, except that punctuation between words becomes a
 * space, and `!` or `$` only stands for a letter inside a word.
 */
export function foldLyric(text: string): string {
  return foldForSearch(text.replace(/[-‐-―/.,…]+|[!$](?![\p{L}\p{N}])/gu, ' '));
}

/**
 * Index of the line where the folded query starts, or null. The query may run
 * over several lines and must start at a word, as the full-text query does.
 */
export function findMatchingLine(
  lines: readonly LyricLine[],
  foldedQuery: string,
): number | null {
  if (!foldedQuery) return null;
  const starts: { offset: number; index: number }[] = [];
  let joined = '';
  lines.forEach((line, index) => {
    const folded = foldLyric(line.text);
    if (!folded) return;
    if (joined) joined += ' ';
    starts.push({ offset: joined.length, index });
    joined += folded;
  });

  const at = ` ${joined}`.indexOf(` ${foldedQuery}`);
  if (at < 0) return null;
  let found: number | null = null;
  for (const start of starts) {
    if (start.offset > at) break;
    found = start.index;
  }
  return found;
}
