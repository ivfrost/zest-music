/**
 * Our own genre rules. They win over MusicBrainz names and beets aliases.
 * Spellings are compared by genreKey, so case, spacing, hyphens, accents and
 * "&" against "and" need no entry.
 */

/** Variant -> canonical genre. True spelling variants only. */
export const ALIAS_OVERRIDES: readonly (readonly [string, string])[] = [
  ['alternrock', 'alternative rock'],
  ['alt country', 'alternative country'],
  ["r'n'b", 'r&b'],
  ['rhythm and blues', 'r&b'],
  ["drum'n'bass", 'drum and bass'],
  ['bebob', 'bebop'],
  ['new wave of british heavy metal', 'nwobhm'],
  ['acapella', 'a cappella'],
  ['a capella', 'a cappella'],
  ['humour', 'humor'],
];

/** Values that taggers write when they have no genre. */
export const PLACEHOLDER_GENRES: readonly string[] = [
  'unknown',
  '<unknown>',
  '[unknown]',
  'unknown genre',
  'other',
  'none',
  'no genre',
  'n/a',
  'null',
  'undefined',
  'untagged',
  'genre',
  'default',
  'default genre',
  'music',
  'misc',
  'miscellaneous',
  'various',
];

/**
 * Labels that say what a track is for, not how it sounds. They can add to a
 * score but never make a song qualify. Tested against the genre key.
 */
export const WEAK_GENRE_KEY =
  /soundtrack|christmas|xmas|holiday|^(ost|score|filmscore)$/;
