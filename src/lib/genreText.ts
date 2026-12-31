/** Spelling folds shared by genre matching and the table generator. */

/**
 * Lowercases and unifies width, quotes, underscores, spacing and Latin accents.
 * Accents on other scripts stay, because they change the letter.
 */
export function foldGenre(value: string): string {
  return (
    value
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[‘’ʼ`´]/g, "'")
      .replace(/_/g, ' ')
      .normalize('NFD')
      // biome-ignore lint/suspicious/noMisleadingCharacterClass: accent range.
      .replace(/([a-z])[\u0300-\u036f]+/g, '$1')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Comparison key: also ignores spaces, hyphens and "&" against "and". */
export function genreKey(value: string): string {
  const folded = foldGenre(value);
  return folded.replace(/&/g, 'and').replace(/[\s\-‐-―]/g, '') || folded;
}
