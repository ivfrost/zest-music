import { GENRE_NAMES } from '@/lib/genreData.generated';
import { canonicalGenre, comparableGenres } from '@/lib/genres';
import { generateSimilarBatch } from '@/lib/similarQueue';
import {
  type SimilaritySong,
  computeSimilarity,
  resolveSeedGenres,
} from '@/lib/similarity';
import { describe, expect, it } from 'vitest';

function song(
  id: string,
  genres: string[],
  overrides: Partial<SimilaritySong> = {},
): SimilaritySong {
  return {
    id,
    title: id,
    uri: `content://${id}`,
    identityKey: id,
    artistIds: [id],
    releaseId: id,
    recordingMbid: null,
    genres,
    releaseYear: null,
    releaseType: null,
    favorite: false,
    playCount: 0,
    skipCount: 0,
    offeredCount: 0,
    ...overrides,
  };
}

const compare = (a: string[], b: string[]) =>
  computeSimilarity(song('a', a), song('b', b));
const exact = (a: string, b: string) =>
  compare([a], [b]).breakdown.exactGenres > 0;
const same = (a: string, b: string) =>
  expect(canonicalGenre(a), `${a} = ${b}`).toBe(canonicalGenre(b));
const apart = (a: string, b: string) =>
  expect(canonicalGenre(a), `${a} != ${b}`).not.toBe(canonicalGenre(b));

describe('spelling', () => {
  it('ignores case, spacing, hyphens, underscores, accents and "&"', () => {
    same('Hip-Hop', 'hip hop');
    same('  HIP_HOP ', 'hiphop');
    same('Synth-Pop', 'synthpop');
    same('Trip Hop', 'trip-hop');
    same('Forró', 'forro');
    same('Drum & Bass', 'drum and bass');
    same('Rock’n’Roll', 'rock and roll');
  });

  it('keeps accents that change the letter outside Latin script', () => {
    apart('が', 'か');
    apart('й', 'и');
  });
});

describe('aliases', () => {
  it('applies beets defaults to spellings MusicBrainz does not have', () => {
    same('dnb', 'drum and bass');
    same('D&B', 'drum and bass');
    same('rnb', 'R&B');
    same('alt rock', 'alternative rock');
    same('prog rock', 'progressive rock');
    same('shoegazing', 'shoegaze');
    same('psych rock', 'psychedelic rock');
    same('synth wave', 'synthwave');
    same('Old-Skool Death Metal', 'old school death metal');
    same('old school jungle', 'oldschool jungle');
  });

  it('applies our overrides', () => {
    same('AlternRock', 'alternative rock');
    same('alt-country', 'alternative country');
    same("Drum'n'Bass", 'drum and bass');
    same("R'n'B", 'r&b');
    same('Rhythm and Blues', 'r&b');
    same('Bebob', 'bebop');
    same('Acapella', 'a cappella');
    same('Humour', 'humor');
  });

  it('never rewrites a MusicBrainz genre into another one', () => {
    apart('punk', 'punk rock');
    apart('metalcore', 'black metal');
    apart('gothic metal', 'gothic rock');
    apart('electronica', 'electronic');
    apart('Pop Rock', 'pop');
  });
});

describe('splitting', () => {
  it('splits Picard, beets and hand-made multi-value tags', () => {
    const expected = comparableGenres(['shoegaze', 'dream pop']);
    for (const tags of [
      ['Shoegaze', 'Dream Pop'], // Picard or beets repeated fields
      ['Shoegaze; Dream Pop'], // Picard joined value
      ['Shoegaze, Dream Pop'], // beets joined value
      ['Shoegaze/Dream Pop'],
      ['Shoegaze\u0000Dream Pop'],
      [' shoegaze ;; DREAM-POP ,'],
    ])
      expect(comparableGenres(tags), tags.join('|')).toEqual(expected);
  });

  it('keeps known names that contain a separator', () => {
    expect(comparableGenres(['Pop/Funk'])).toHaveLength(1);
    expect(comparableGenres(['R/B'])).toEqual(comparableGenres(['r&b']));
    expect(comparableGenres(['Pop/Funk; Jazz'])).toHaveLength(2);
  });

  it('keeps the numeric ID3 mapping inside joined values', () => {
    expect(comparableGenres(['17/8'])).toEqual(
      comparableGenres(['rock', 'jazz']),
    );
    expect(comparableGenres(['(17)'])).toEqual(comparableGenres(['Rock']));
  });

  it('survives empty and hostile values', () => {
    expect(comparableGenres(['', ' ; , / ', '999'])).toEqual([]);
    expect(comparableGenres(['constructor', '__proto__'])).toHaveLength(2);
    expect(comparableGenres(['-', '???'])).toEqual([]);
  });
});

describe('matching', () => {
  it('matches unknown and non-English tags only with themselves', () => {
    expect(exact('Zzyzx Core', 'zzyzx-core')).toBe(true);
    expect(exact('日本のロック', '日本のロック')).toBe(true);
    expect(exact('Zzyzx Core', 'Qwerty Wave')).toBe(false);
    expect(compare(['Zzyzx Core'], ['Qwerty Wave']).qualified).toBe(false);
  });

  it('matches across tagging styles', () => {
    expect(exact('Hip-Hop/Rap', 'hip hop')).toBe(true);
    expect(exact('Pop; Synthpop', 'Synth-Pop')).toBe(true);
    expect(exact('Electronic, Trip Hop', 'trip-hop')).toBe(true);
  });

  it('keeps the tier separations for every spelling', () => {
    const metal = compare(['Metal-Core'], ['Black  Metal']);
    expect(metal.qualified).toBe(false);
    expect(compare(['Hip_Hop'], ['Country']).qualified).toBe(false);
  });

  it('gives spelling variants the same rarity in the queue', () => {
    const score = (variant: string) =>
      generateSimilarBatch({
        seed: song('seed', ['synthpop']),
        songs: [song('x', [variant]), song('y', ['polka']), song('z', ['ska'])],
        recentIds: [],
        lockedExcludeIds: [],
        artistHistory: [],
        count: 1,
        rng: () => 0,
      })[0]?.score;
    expect(score('Synth-Pop')).toBeDefined();
    expect(score('Synth-Pop')).toBe(score('synthpop'));
  });
});

describe('junk and placeholders', () => {
  it('counts placeholders, junk and broken encodings as no genre', () => {
    for (const junk of [
      'Unknown',
      '<unknown>',
      'Unknown Genre',
      'Other',
      '(12)',
      'None',
      'N/A',
      'Genre',
      'Misc',
      'http://example.com/music',
      'www.example.com',
      'M\u00c3\u00basica',
      'Rock\ufffd',
      'Po\u0081p',
      '\ufeff',
    ])
      expect(comparableGenres([junk]), junk).toEqual([]);
  });

  it('keeps the good values next to bad ones', () => {
    expect(comparableGenres(['Unknown; Rock', 'J\u00c3\u00a9zz'])).toEqual(
      comparableGenres(['rock']),
    );
    expect(comparableGenres(['Música Popular'])).toHaveLength(1);
  });

  it('dedupes after normalizing', () => {
    expect(
      comparableGenres(['Hip-Hop', 'hip hop; HIPHOP', 'DnB', 'Drum & Bass']),
    ).toHaveLength(2);
  });

  it('falls back to the same artist when the seed only has junk', () => {
    const seed = song('seed', ['Unknown'], { artistIds: ['x'] });
    const other = song('other', ['Trip Hop'], { artistIds: ['x'] });
    const resolved = resolveSeedGenres(seed, [seed, other]);
    expect(comparableGenres(resolved.genres)).toEqual(
      comparableGenres(['trip-hop']),
    );
  });
});

describe('weak labels', () => {
  it('never qualifies on soundtrack or holiday labels alone', () => {
    for (const [a, b] of [
      ['Soundtrack', 'Soundtrack'],
      ['Original Soundtrack', 'OST'],
      ['Soundtrack', 'Classical'],
      ['Christmas', 'Christmas'],
      ['Holiday Music', 'Holiday Music'],
      ['Christmas Pop', 'Christmas Pop'],
    ])
      expect(compare([a], [b]).qualified, `${a} ~ ${b}`).toBe(false);
  });

  it('still lets another link qualify those songs', () => {
    expect(
      compare(['Soundtrack', 'Jazz'], ['Soundtrack', 'Jazz']).qualified,
    ).toBe(true);
    expect(
      computeSimilarity(
        song('a', ['Christmas'], { artistIds: ['x'] }),
        song('b', ['Christmas'], { artistIds: ['x'] }),
      ).qualified,
    ).toBe(true);
  });
});

describe('many tags', () => {
  it('does not dilute a strong specific match', () => {
    const one = compare(['shoegaze'], ['shoegaze']).similarity;
    const many = compare(
      ['shoegaze', 'jazz', 'polka', 'techno', 'country'],
      ['shoegaze', 'salsa', 'opera', 'reggae'],
    ).similarity;
    expect(many).toBeGreaterThanOrEqual(one);
  });

  it('lets the specific genre win over its broad parent', () => {
    expect(
      compare(['Metal', 'Black Metal'], ['Metal', 'Metalcore']).qualified,
    ).toBe(false);
    expect(compare(['Rock; Shoegaze'], ['Rock; Hard Rock']).qualified).toBe(
      false,
    );
  });

  it('keeps the broad tag when one song has nothing more specific', () => {
    expect(exact('Rock', 'Rock')).toBe(true);
    expect(compare(['Rock'], ['Rock', 'Shoegaze']).qualified).toBe(true);
  });
});

describe('generated tables', () => {
  it('gives every listed genre a stable canonical form', () => {
    for (const name of GENRE_NAMES) {
      const once = canonicalGenre(name);
      expect(canonicalGenre(once), name).toBe(once);
    }
  });
});

describe('MusicBrainz families', () => {
  const related = (a: string, b: string) =>
    compare([a], [b]).breakdown.subfamilyGenres > 0;
  const expectRelated = (pairs: string[][]) => {
    for (const [a, b] of pairs) expect(related(a, b), `${a} ~ ${b}`).toBe(true);
  };
  const expectApart = (pairs: string[][]) => {
    for (const [a, b] of pairs)
      expect(compare([a], [b]).qualified, `${a} / ${b}`).toBe(false);
  };

  it('places genres we lack next to their direct family', () => {
    expectRelated([
      ['grunge', 'shoegaze'], // rock
      ['jangle pop', 'power pop'], // pop
      ['acid techno', 'detroit techno'], // electronic
      ['opera buffa', 'opera'], // classical
      ['cool jazz', 'hard bop'], // jazz
      ['timba', 'salsa'], // latin
      ['celtic metal', 'folk metal'], // metal
      ['dhrupad', 'khyal'], // regional
    ]);
  });

  it('follows both sides of a fusion', () => {
    expectRelated([
      ['rap rock', 'hip hop'],
      ['emo pop', 'pop punk'],
    ]);
  });

  it('does not reach past the direct family or through a broad genre', () => {
    expectApart([
      ['celtic metal', 'gothic metal'],
      ['gothic metal', 'black metal'],
      ['jazz rock', 'acoustic rock'],
      ['jangle pop', 'rock'],
      ['pop rock', 'jazz rock'],
    ]);
    expect(
      compare(['Rock; Jazz Rock'], ['Rock; Acoustic Rock']).qualified,
    ).toBe(false);
  });

  it('keeps our tiers over MusicBrainz links', () => {
    expectApart([
      ['metalcore', 'black metal'],
      ['hip-hop', 'country'],
    ]);
  });
});
