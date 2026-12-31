import {
  BEETS_ALIASES,
  GENRE_LINKS,
  GENRE_NAMES,
  MUSICBRAINZ_GENRE_COUNT,
} from './genreData.generated';
import {
  ALIAS_OVERRIDES,
  PLACEHOLDER_GENRES,
  WEAK_GENRE_KEY,
} from './genreOverrides';
import { foldGenre, genreKey } from './genreText';

/** Numeric ID3v1/Winamp genres (0–191) mapped to readable genre names. */
export const ID3_GENRE_NAMES: readonly string[] = [
  'Blues',
  'Classic Rock',
  'Country',
  'Dance',
  'Disco',
  'Funk',
  'Grunge',
  'Hip-Hop',
  'Jazz',
  'Metal',
  'New Age',
  'Oldies',
  'Other',
  'Pop',
  'R&B',
  'Rap',
  'Reggae',
  'Rock',
  'Techno',
  'Industrial',
  'Alternative',
  'Ska',
  'Death Metal',
  'Pranks',
  'Soundtrack',
  'Euro-Techno',
  'Ambient',
  'Trip-Hop',
  'Vocal',
  'Jazz+Funk',
  'Fusion',
  'Trance',
  'Classical',
  'Instrumental',
  'Acid',
  'House',
  'Game',
  'Sound Clip',
  'Gospel',
  'Noise',
  'AlternRock',
  'Bass',
  'Soul',
  'Punk',
  'Space',
  'Meditative',
  'Instrumental Pop',
  'Instrumental Rock',
  'Ethnic',
  'Gothic',
  'Darkwave',
  'Techno-Industrial',
  'Electronic',
  'Pop-Folk',
  'Eurodance',
  'Dream',
  'Southern Rock',
  'Comedy',
  'Cult',
  'Gangsta',
  'Top 40',
  'Christian Rap',
  'Pop/Funk',
  'Jungle',
  'Native American',
  'Cabaret',
  'New Wave',
  'Psychedelic',
  'Rave',
  'Showtunes',
  'Trailer',
  'Lo-Fi',
  'Tribal',
  'Acid Punk',
  'Acid Jazz',
  'Polka',
  'Retro',
  'Musical',
  'Rock & Roll',
  'Hard Rock',
  'Folk',
  'Folk-Rock',
  'National Folk',
  'Swing',
  'Fast Fusion',
  'Bebob',
  'Latin',
  'Revival',
  'Celtic',
  'Bluegrass',
  'Avantgarde',
  'Gothic Rock',
  'Progressive Rock',
  'Psychedelic Rock',
  'Symphonic Rock',
  'Slow Rock',
  'Big Band',
  'Chorus',
  'Easy Listening',
  'Acoustic',
  'Humour',
  'Speech',
  'Chanson',
  'Opera',
  'Chamber Music',
  'Sonata',
  'Symphony',
  'Booty Bass',
  'Primus',
  'Porn Groove',
  'Satire',
  'Slow Jam',
  'Club',
  'Tango',
  'Samba',
  'Folklore',
  'Ballad',
  'Power Ballad',
  'Rhythmic Soul',
  'Freestyle',
  'Duet',
  'Punk Rock',
  'Drum Solo',
  'A capella',
  'Euro-House',
  'Dance Hall',
  'Goa',
  'Drum & Bass',
  'Club-House',
  'Hardcore',
  'Terror',
  'Indie',
  'BritPop',
  'World',
  'Polsk Punk',
  'Beat',
  'Christian Gangsta Rap',
  'Heavy Metal',
  'Black Metal',
  'Crossover',
  'Contemporary Christian',
  'Christian Rock',
  'Merengue',
  'Salsa',
  'Thrash Metal',
  'Anime',
  'JPop',
  'Synthpop',
  'Abstract',
  'Art Rock',
  'Baroque',
  'Bhangra',
  'Big Beat',
  'Breakbeat',
  'Chillout',
  'Downtempo',
  'Dub',
  'EBM',
  'Eclectic',
  'Electro',
  'Electroclash',
  'Emo',
  'Experimental',
  'Garage',
  'Global',
  'IDM',
  'Illbient',
  'Industro-Goth',
  'Jam Band',
  'Krautrock',
  'Leftfield',
  'Lounge',
  'Math Rock',
  'New Romantic',
  'Nu-Breakz',
  'Post-Punk',
  'Post-Rock',
  'Psytrance',
  'Shoegaze',
  'Space Rock',
  'Trop Rock',
  'World Music',
  'Neoclassical',
  'Audiobook',
  'Audio Theatre',
  'Neue Deutsche Welle',
  'Podcast',
  'Indie Rock',
  'G-Funk',
  'Dubstep',
  'Garage Rock',
  'Psybient',
];

const MAX_GENRES_PER_SONG = 16;

export function normalizeGenreText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function genreFromNumeric(code: number): string | null {
  const name = ID3_GENRE_NAMES[code];
  return name ? normalizeGenreText(name) : null;
}

/**
 * Maps numeric ID3 genres (including parenthesized forms such as "(17)" or
 * "17", and "(17)Rock" trailing text) to readable lowercase names.
 */
export function normalizeGenre(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const pureNumeric = trimmed.match(/^\(?(\d{1,3})\)?$/);
  if (pureNumeric) return genreFromNumeric(Number(pureNumeric[1]));

  const prefixedNumeric = trimmed.match(/^\((\d{1,3})\)\s*(.*)$/);
  if (prefixedNumeric) {
    const rest = normalizeGenreText(prefixedNumeric[2] ?? '');
    if (rest) return rest;
    return genreFromNumeric(Number(prefixedNumeric[1]));
  }

  if (/^\d+$/.test(trimmed)) return null;
  const normalized = normalizeGenreText(trimmed);
  return normalized || null;
}

export function normalizeGenres(values: readonly string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    const normalized = normalizeGenre(value);
    if (!normalized || result.includes(normalized)) continue;
    result.push(normalized);
    if (result.length >= MAX_GENRES_PER_SONG) break;
  }
  return result;
}

/** Parses the JSON genre list stored on a song row. */
export function parseStoredGenres(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return normalizeGenres(
      parsed.filter((item): item is string => typeof item === 'string'),
    );
  } catch {
    return [];
  }
}

export function serializeGenres(values: readonly string[]): string {
  return JSON.stringify(normalizeGenres(values));
}

const MUSICBRAINZ_KEYS = new Set(
  GENRE_NAMES.slice(0, MUSICBRAINZ_GENRE_COUNT).map(genreKey),
);
const OVERRIDES = new Map(
  ALIAS_OVERRIDES.map(([variant, genre]) => [
    genreKey(variant),
    genreKey(genre),
  ]),
);
const ALIASES = BEETS_ALIASES.map(
  ([pattern, template]) => [new RegExp(`^(?:${pattern})$`), template] as const,
);
const PLACEHOLDERS = new Set(PLACEHOLDER_GENRES.map(genreKey));
const canonicalCache = new Map<string, string>();

/** The replacement of the first beets pattern that matches the whole text. */
function beetsAlias(folded: string): string | null {
  for (const text of [folded, folded.replace(/\band\b/g, '&')]) {
    for (const [pattern, template] of ALIASES) {
      if (pattern.test(text)) return text.replace(pattern, template);
    }
  }
  return null;
}

/**
 * Comparison identity of one genre: our overrides first, then MusicBrainz
 * names as they are, then beets aliases. Unknown names keep their own key.
 * Not for storage or display.
 */
export function canonicalGenre(value: string): string {
  const cached = canonicalCache.get(value);
  if (cached !== undefined) return cached;

  const folded = foldGenre(value);
  const key = genreKey(folded);
  let result = OVERRIDES.get(key);
  if (result === undefined) {
    const alias = MUSICBRAINZ_KEYS.has(key) ? null : beetsAlias(folded);
    result = alias === null ? key : genreKey(alias);
  }
  canonicalCache.set(value, result);
  return result;
}

export function isWeakGenre(genre: string): boolean {
  return WEAK_GENRE_KEY.test(canonicalGenre(genre));
}

/** Names that stay whole even when they contain a separator. */
const WHOLE_NAMES = new Set(
  [...GENRE_NAMES, ...ID3_GENRE_NAMES, ...PLACEHOLDER_GENRES].map(genreKey),
);

/** Replacement characters, stray control codes and UTF-8 read as Latin-1. */
const BROKEN_TEXT =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: finds them.
  /[\ufffd\u0001-\u0008\u000e-\u001f\u007f-\u009f]|[ÃÐ][\u0080-\u00bf]|â€/;
const ONLY_PUNCTUATION = /^[\s!-/:-@[-`{-~‐-―…]*$/;
const URL_TEXT = /https?:\/\/|www\./i;

function splitSlashes(part: string): string[] {
  if (URL_TEXT.test(part)) return [];
  const folded = foldGenre(part);
  if (WHOLE_NAMES.has(genreKey(folded)) || beetsAlias(folded) !== null)
    return [part];
  return part.split('/');
}

/**
 * The genres of one track as compared for similarity: multi-value tags are
 * split, junk is dropped and the rest is canonical and unique.
 */
export function comparableGenres(values: readonly string[]): string[] {
  const result = new Set<string>();
  const parts = values
    // biome-ignore lint/suspicious/noControlCharactersInRegex: ID3 null.
    .flatMap(value => value.split(/[\u0000;,；]/))
    .flatMap(splitSlashes);
  for (const part of parts) {
    if (BROKEN_TEXT.test(part) || ONLY_PUNCTUATION.test(part)) continue;
    const readable = normalizeGenre(part);
    if (!readable) continue;
    const genre = canonicalGenre(readable);
    if (!PLACEHOLDERS.has(genre)) result.add(genre);
    if (result.size >= MAX_GENRES_PER_SONG) break;
  }
  return [...result];
}

export type GenreTaxonomy = {
  parent: string | null;
  subfamily: string | null;
};

const GENRE_TAXONOMY = new Map<string, GenreTaxonomy>();

function addTaxonomy(
  parent: string,
  subfamily: string | null,
  genres: readonly string[],
): void {
  for (const genre of genres) {
    GENRE_TAXONOMY.set(canonicalGenre(genre), { parent, subfamily });
  }
}

// Hip-hop family: these tags are related enough to match at subfamily level.
addTaxonomy('hip-hop', 'hip-hop', [
  'hip-hop',
  'hip hop',
  'hiphop',
  'rap',
  'trap',
  'cloud rap',
  'drill',
  'grime',
  'phonk',
  'gangsta rap',
  'gangsta',
  'crunk',
  'horrorcore',
  'boom bap',
  'southern rap',
  'west coast rap',
  'east coast rap',
  'underground hip hop',
  'lo-fi hip hop',
  'emo rap',
  'trap metal',
  'conscious hip hop',
]);

// Rock
addTaxonomy('rock', null, ['rock']);
addTaxonomy('rock', 'classic-rock', [
  'classic rock',
  'hard rock',
  'blues rock',
  'garage rock',
  'psychedelic rock',
  'southern rock',
  'glam rock',
  'surf rock',
  'rock & roll',
  'rock and roll',
  'rockabilly',
  'space rock',
  'stoner rock',
  'desert rock',
  'pub rock',
]);
addTaxonomy('rock', 'alternative-rock', [
  'alternative rock',
  'alt rock',
  'indie rock',
  'shoegaze',
  'post-punk',
  'new wave',
  'gothic rock',
  'emo',
  'noise rock',
  'krautrock',
  'post-rock',
  'math rock',
]);
addTaxonomy('rock', 'progressive-rock', [
  'progressive rock',
  'art rock',
  'symphonic rock',
  'experimental rock',
]);
addTaxonomy('rock', 'punk', [
  'punk',
  'punk rock',
  'pop punk',
  'hardcore punk',
  'skate punk',
  'crust punk',
  'street punk',
]);

// Metal: metalcore and black metal are deliberately different subfamilies.
addTaxonomy('metal', null, ['metal']);
addTaxonomy('metal', 'heavy-metal', [
  'heavy metal',
  'traditional heavy metal',
  'power metal',
  'speed metal',
  'nwobhm',
]);
addTaxonomy('metal', 'black-metal', [
  'black metal',
  'atmospheric black metal',
  'depressive black metal',
  'symphonic black metal',
  'raw black metal',
  'blackgaze',
]);
addTaxonomy('metal', 'death-metal', [
  'death metal',
  'melodic death metal',
  'technical death metal',
  'brutal death metal',
  'deathgrind',
  'slam death metal',
]);
addTaxonomy('metal', 'thrash-metal', ['thrash metal', 'crossover thrash']);
addTaxonomy('metal', 'doom-metal', [
  'doom metal',
  'stoner metal',
  'sludge metal',
  'funeral doom',
]);
addTaxonomy('metal', 'metalcore', [
  'metalcore',
  'post-hardcore',
  'melodic hardcore',
  'deathcore',
  'mathcore',
  'electronicore',
  'easycore',
]);
addTaxonomy('metal', 'alternative-metal', [
  'nu metal',
  'alternative metal',
  'industrial metal',
  'rap metal',
  'groove metal',
]);
addTaxonomy('metal', 'progressive-metal', [
  'progressive metal',
  'djent',
  'symphonic metal',
]);

// Electronic
addTaxonomy('electronic', null, ['electronic', 'electronica', 'edm']);
addTaxonomy('electronic', 'club', [
  'techno',
  'house',
  'deep house',
  'tech house',
  'electro house',
  'electro-house',
  'club',
  'club-house',
  'euro-house',
  'eurodance',
  'dance',
]);
addTaxonomy('electronic', 'bass', [
  'dubstep',
  'drum & bass',
  'drum and bass',
  'dnb',
  'jungle',
  'breakbeat',
  'big beat',
  'future bass',
  'bass',
  'garage',
  'uk garage',
]);
addTaxonomy('electronic', 'ambient', [
  'ambient',
  'downtempo',
  'chillout',
  'idm',
  'trip-hop',
  'illbient',
  'psybient',
]);
addTaxonomy('electronic', 'synth', [
  'trance',
  'psytrance',
  'goa',
  'hardcore',
  'industrial',
  'ebm',
  'electro',
  'synthwave',
  'vaporwave',
  'electroclash',
]);

// Pop
addTaxonomy('pop', null, ['pop']);
addTaxonomy('pop', 'synth-pop', [
  'synthpop',
  'electropop',
  'dance-pop',
  'dance pop',
  'k-pop',
  'j-pop',
  'jpop',
  'bubblegum pop',
  'disco pop',
]);
addTaxonomy('pop', 'indie-pop', [
  'indie pop',
  'dream pop',
  'bedroom pop',
  'art pop',
  'city pop',
  'britpop',
  'chamber pop',
  'twee pop',
]);

// Country, folk, roots
addTaxonomy('country', 'country', [
  'country',
  'contemporary country',
  'country pop',
  'country rock',
  'outlaw country',
  'alt-country',
  'alternative country',
  'honky tonk',
  'western swing',
]);
addTaxonomy('folk', 'folk-americana', [
  'folk',
  'bluegrass',
  'americana',
  'folk rock',
  'singer-songwriter',
  'acoustic',
  'celtic',
  'traditional folk',
]);

// R&B, soul, funk
addTaxonomy('r&b', 'r&b-soul', [
  'r&b',
  'rnb',
  'contemporary r&b',
  'soul',
  'neo soul',
  'quiet storm',
]);
addTaxonomy('r&b', 'funk-disco', ['funk', 'disco', 'motown', 'boogie']);

// Jazz and classical
addTaxonomy('jazz', 'jazz', [
  'jazz',
  'smooth jazz',
  'acid jazz',
  'bebop',
  'bebob',
  'swing',
  'big band',
  'jazz fusion',
  'fusion',
  'latin jazz',
  'vocal jazz',
]);
addTaxonomy('classical', 'classical', [
  'classical',
  'baroque',
  'opera',
  'symphony',
  'symphonic',
  'chamber music',
  'sonata',
  'neoclassical',
  'romantic',
  'modern classical',
  'soundtrack',
  'score',
]);

// Latin, reggae, blues
addTaxonomy('latin', 'latin', [
  'latin',
  'salsa',
  'merengue',
  'tango',
  'samba',
  'bossa nova',
  'reggaeton',
  'cumbia',
  'bachata',
  'flamenco',
]);
addTaxonomy('reggae', 'reggae', [
  'reggae',
  'dub',
  'ska',
  'dancehall',
  'dance hall',
  'rocksteady',
]);
addTaxonomy('blues', 'blues', [
  'blues',
  'delta blues',
  'chicago blues',
  'electric blues',
]);

export function genreTaxonomy(genre: string): GenreTaxonomy {
  return (
    GENRE_TAXONOMY.get(canonicalGenre(genre)) ?? {
      parent: null,
      subfamily: null,
    }
  );
}

type Placement = { families: Set<string>; parents: Set<string> };

/**
 * Places the genres our tiers lack, one step from their MusicBrainz parents.
 * A parent that is itself top-level or broad relates nothing: two kinds of
 * "rock" share no family just because both are rock.
 */
function placeLinkedGenres(): ReadonlyMap<string, Placement> {
  const links = GENRE_LINKS.map(([child, parent]) => [
    canonicalGenre(child),
    canonicalGenre(parent),
  ]);
  const children = new Set(links.map(([child]) => child));
  const parents = new Set(links.map(([, parent]) => parent));
  /** A genre that is narrow enough to be the head of a family. */
  const heads = (genre: string) =>
    children.has(genre) && !GENRE_TAXONOMY.has(genre);
  const placements = new Map<string, Placement>();
  const placement = (genre: string) => {
    const found = placements.get(genre) ?? {
      families: new Set<string>(),
      parents: new Set<string>(),
    };
    placements.set(genre, found);
    return found;
  };

  for (const [child, parent] of links) {
    if (GENRE_TAXONOMY.has(child)) continue;
    const own = placement(child);
    const tier = GENRE_TAXONOMY.get(parent);
    if (tier?.parent) own.parents.add(tier.parent);
    if (tier?.subfamily) own.families.add(tier.subfamily);
    else if (heads(parent)) own.families.add(`mb:${parent}`);
    if (parents.has(child)) own.families.add(`mb:${child}`);
  }
  return placements;
}

const LINKED_GENRES = placeLinkedGenres();

/** The families that make two genres related. Our tiers give exactly one. */
export function genreFamilies(genre: string): readonly string[] {
  const key = canonicalGenre(genre);
  const tier = GENRE_TAXONOMY.get(key);
  if (tier) return tier.subfamily ? [tier.subfamily] : [];
  return [...(LINKED_GENRES.get(key)?.families ?? [])];
}

export function genreParents(genre: string): readonly string[] {
  const key = canonicalGenre(genre);
  const tier = GENRE_TAXONOMY.get(key);
  if (tier) return tier.parent ? [tier.parent] : [];
  return [...(LINKED_GENRES.get(key)?.parents ?? [])];
}

/** A tag such as "rock" or "metal" that only names a top tier. */
export function isBroadGenre(genre: string): boolean {
  const tier = GENRE_TAXONOMY.get(canonicalGenre(genre));
  return tier !== undefined && tier.subfamily === null;
}

export function genreParent(genre: string): string | null {
  return genreParents(genre)[0] ?? null;
}

export function genreSubfamily(genre: string): string | null {
  return genreFamilies(genre)[0] ?? null;
}
