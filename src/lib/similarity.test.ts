import { canonicalGenre } from '@/lib/genres';
import {
  BEHAVIOR_BONUS_CAP,
  EXACT_GENRE_WEIGHT,
  MIN_SIMILARITY,
  RECOMMENDED_BONUS,
  SUBFAMILY_GENRE_WEIGHT,
  type SimilaritySong,
  computeSimilarity,
  pickWeighted,
  resolveSeedGenres,
} from '@/lib/similarity';
import { describe, expect, it } from 'vitest';

function song(overrides: Partial<SimilaritySong> = {}): SimilaritySong {
  return {
    id: 'song',
    title: 'Song',
    uri: 'content://song',
    identityKey: 'key',
    artistIds: ['artist'],
    releaseId: 'release',
    recordingMbid: null,
    genres: [],
    releaseYear: null,
    releaseType: null,
    favorite: false,
    playCount: 0,
    skipCount: 0,
    offeredCount: 0,
    ...overrides,
  };
}

describe('similarity scoring', () => {
  it('scores exact genres highest and same subfamily lower', () => {
    const seed = song({
      genres: ['metalcore'],
      artistIds: ['a1'],
      releaseId: 'r-seed',
    });
    const exact = computeSimilarity(
      seed,
      song({ genres: ['metalcore'], artistIds: ['a2'], releaseId: 'r-exact' }),
    );
    const subfamily = computeSimilarity(
      seed,
      song({ genres: ['deathcore'], artistIds: ['a2'], releaseId: 'r-sub' }),
    );
    expect(exact.qualified).toBe(true);
    expect(subfamily.qualified).toBe(true);
    expect(exact.similarity).toBeCloseTo(EXACT_GENRE_WEIGHT);
    expect(subfamily.similarity).toBeCloseTo(SUBFAMILY_GENRE_WEIGHT);
    expect(exact.similarity).toBeGreaterThan(subfamily.similarity);
  });

  it('does not qualify a broad parent alone when a track has a specific genre', () => {
    const metalcoreSeed = song({ genres: ['metalcore'], artistIds: ['a1'] });
    const blackMetal = song({ genres: ['black metal'], artistIds: ['a2'] });
    expect(computeSimilarity(metalcoreSeed, blackMetal).qualified).toBe(false);

    const broadSeed = song({ genres: ['metal'], artistIds: ['a3'] });
    const deathMetal = song({ genres: ['death metal'], artistIds: ['a4'] });
    expect(computeSimilarity(broadSeed, deathMetal).qualified).toBe(false);
    expect(computeSimilarity(metalcoreSeed, broadSeed).qualified).toBe(false);
  });

  it('groups hip-hop, rap, trap and cloud rap at subfamily level', () => {
    const seed = song({ genres: ['hip-hop'], artistIds: ['a1'] });
    for (const genre of ['rap', 'trap', 'cloud rap']) {
      const result = computeSimilarity(
        seed,
        song({ genres: [genre], artistIds: ['a2'] }),
      );
      expect(result.qualified).toBe(true);
      expect(result.similarity).toBeGreaterThanOrEqual(MIN_SIMILARITY);
    }
  });

  it('weights rarer genres in the library above common ones', () => {
    const stats = {
      counts: new Map([
        [canonicalGenre('deathcore'), 1],
        [canonicalGenre('post-hardcore'), 50],
        [canonicalGenre('metalcore'), 5],
      ]),
      total: 100,
    };
    const seed = song({ genres: ['metalcore'], artistIds: ['a1'] });
    const rare = computeSimilarity(
      seed,
      song({ genres: ['deathcore'], artistIds: ['a2'] }),
      stats,
    );
    const common = computeSimilarity(
      seed,
      song({ genres: ['post-hardcore'], artistIds: ['a2'] }),
      stats,
    );
    expect(rare.similarity).toBeGreaterThan(common.similarity);
  });

  it('never lets year, type, favorite or plays qualify an unlinked song', () => {
    const seed = song({
      genres: ['hip-hop'],
      artistIds: ['a1'],
      releaseId: 'r1',
      releaseYear: 2020,
      releaseType: 'album',
    });
    const country = song({
      genres: ['country'],
      artistIds: ['a2'],
      releaseId: 'r2',
      releaseYear: 2020,
      releaseType: 'album',
      favorite: true,
      playCount: 100_000,
    });
    const result = computeSimilarity(seed, country);
    expect(result.qualified).toBe(false);
    expect(result.score).toBe(0);
  });

  it('caps favorite and play bonuses on linked songs', () => {
    const seed = song({ genres: ['rock'] });
    const favorite = computeSimilarity(
      seed,
      song({ genres: ['rock'], favorite: true, playCount: 1_000_000 }),
    );
    const plain = computeSimilarity(seed, song({ genres: ['rock'] }));
    expect(favorite.score - plain.score).toBeLessThanOrEqual(
      BEHAVIOR_BONUS_CAP,
    );
  });

  it('subtracts skip and recent-offer penalties', () => {
    const seed = song({ genres: ['rock'] });
    const clean = computeSimilarity(seed, song({ genres: ['rock'] }));
    const skipped = computeSimilarity(
      seed,
      song({ genres: ['rock'], skipCount: 10 }),
    );
    const offered = computeSimilarity(
      seed,
      song({ genres: ['rock'], offeredCount: 3 }),
    );
    expect(skipped.score).toBeLessThan(clean.score);
    expect(offered.score).toBeLessThan(clean.score);
  });

  it('falls back to the same artist genres when the seed has no genre', () => {
    const seed = song({ id: 'seed', genres: [], artistIds: ['a1'] });
    const sameArtist = song({
      id: 'same',
      genres: ['hip-hop'],
      artistIds: ['a1'],
      releaseId: 'r2',
    });
    const resolved = resolveSeedGenres(seed, [seed, sameArtist]);
    expect(resolved.genres).toEqual(['hip-hop']);
    const rap = computeSimilarity(
      resolved,
      song({ genres: ['rap'], artistIds: ['a2'], releaseId: 'r3' }),
    );
    expect(rap.qualified).toBe(true);
    expect(rap.similarity).toBeGreaterThanOrEqual(MIN_SIMILARITY);
  });

  it('picks weighted random with the supplied generator', () => {
    const items = ['a', 'b', 'c'];
    expect(pickWeighted(items, [10, 0, 0], () => 0)).toBe('a');
    expect(pickWeighted(items, [1, 1, 1], () => 0.99)).toBe('c');
  });
});

describe('ListenBrainz recommendations', () => {
  it('raise the ranking slightly but never qualify a song', () => {
    const seed = song({ id: 'seed', genres: ['rock'] });
    const match = song({ artistIds: ['other'], genres: ['rock'] });
    const plain = computeSimilarity(seed, match);
    const boosted = computeSimilarity(seed, { ...match, recommended: true });
    expect(boosted.similarity).toBe(plain.similarity);
    expect(boosted.score - plain.score).toBeCloseTo(RECOMMENDED_BONUS);
    expect(
      computeSimilarity(
        seed,
        song({ artistIds: ['other'], genres: ['polka'], recommended: true }),
      ).qualified,
    ).toBe(false);
  });
});
