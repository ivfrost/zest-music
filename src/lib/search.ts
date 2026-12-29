/** Stylized punctuation standing in for a letter: P!nk, Ke$ha, A$AP. */
const PUNCTUATION_FOLDS: Record<string, string> = {
  '!': 'i',
  $: 's',
};

/** Latin letters whose accent is a stroke or ligature, not a combining mark. */
const LATIN_FOLDS: Record<string, string> = {
  ł: 'l',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
  ħ: 'h',
};

/** Cyrillic to Latin, so Latin typing finds Cyrillic names and the reverse. */
const CYRILLIC_FOLDS: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  і: 'i',
  ї: 'i',
  є: 'e',
  ґ: 'g',
  ў: 'u',
};

/**
 * Folds text for search: case, accents, punctuation, stroke letters and Cyrillic
 * all collapse to a comparable Latin form, so `lodz` matches `Łódź`, `kino`
 * matches `Кино`, and `pink` matches `P!nk`.
 */
export function foldForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[!$]/g, char => PUNCTUATION_FOLDS[char] ?? char)
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/[łøđðþßæœıħ]/g, char => LATIN_FOLDS[char] ?? char)
    .replace(/[\u0400-\u04ff]/g, char => CYRILLIC_FOLDS[char] ?? char)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Keeps edits under 25% of the word so short queries stay unambiguous. */
function maxEditsForLength(length: number): number {
  if (length <= 4) return 0;
  if (length <= 8) return 1;
  return 2;
}

/** Optimal string alignment distance (transposition = 1), or null above `max`. */
function boundedEditDistance(a: string, b: string, max: number): number | null {
  if (a === b) return 0;
  if (max === 0 || Math.abs(a.length - b.length) > max) return null;

  let prevPrev: number[] | null = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    const curr = new Array<number>(b.length + 1);
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (
        prevPrev &&
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        value = Math.min(value, prevPrev[j - 2] + 1);
      }
      curr[j] = value;
    }
    prevPrev = prev;
    prev = curr;
  }

  return prev[b.length] <= max ? prev[b.length] : null;
}

/**
 * Scores a match against folded strings: lower is better, `null` is no match.
 * Exact, prefix and substring hits rank above word-level fuzzy matches.
 */
export function scoreSearchMatch(
  foldedQuery: string,
  foldedTarget: string,
): number | null {
  if (!foldedQuery) return null;
  if (foldedTarget === foldedQuery) return 0;
  if (foldedTarget.startsWith(foldedQuery)) return 1;
  if (foldedTarget.includes(foldedQuery)) return 2;

  const queryWords = foldedQuery.split(' ').filter(Boolean);
  const targetWords = foldedTarget.split(' ').filter(Boolean);
  if (queryWords.length === 0 || targetWords.length === 0) return null;

  let totalDistance = 0;
  for (const queryWord of queryWords) {
    const maxEdits = maxEditsForLength(queryWord.length);
    let best: number | null = null;
    for (const targetWord of targetWords) {
      const distance = boundedEditDistance(queryWord, targetWord, maxEdits);
      if (distance === null) continue;
      if (best === null || distance < best) best = distance;
      if (best === 0) break;
    }
    if (best === null) return null;
    totalDistance += best;
  }

  return 3 + totalDistance;
}
