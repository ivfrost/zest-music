import { createMatcher } from '@/lib/discover/matching';
import { describe, expect, it } from 'vitest';
import {
  type RemoteFavorite,
  describeNothingToImport,
  planFavoritesImport,
} from './importFavorites';

const find = createMatcher([
  { songId: 'a', title: 'One', artists: ['Band'], recordingMbid: 'mbid-a' },
  { songId: 'b', title: 'Two', artists: ['Band'], recordingMbid: null },
  { songId: 'c', title: 'Three', artists: ['Band'], recordingMbid: null },
]);

const favorite = (
  over: Partial<RemoteFavorite> & { createdAt?: number },
): RemoteFavorite => ({
  recordingMbid: null,
  recordingMsid: null,
  artist: null,
  title: null,
  createdAt: null,
  ...over,
});

const remote = [
  favorite({ artist: 'BAND', title: 'two', createdAt: 200 }),
  favorite({ recordingMbid: 'mbid-a', createdAt: 100 }),
  favorite({ artist: 'Other', title: 'Song', createdAt: 300 }),
  favorite({ recordingMbid: 'unknown' }),
];

describe('importing favorites', () => {
  it('matches by recording ID, then by name, oldest first', () => {
    const plan = planFavoritesImport(remote, find, new Set(), new Set());
    expect(plan.add.map(entry => entry.songId)).toEqual(['a', 'b']);
    expect(plan.found).toBe(2);
    expect(plan.total).toBe(4);
    expect(plan.unmatched).toEqual(['Other – Song']);
  });

  it('adds nothing that is already there or being removed', () => {
    const plan = planFavoritesImport(
      remote,
      find,
      new Set(['a']),
      new Set(['b']),
    );
    expect(plan.add).toEqual([]);
    expect(plan.found).toBe(2);
  });

  it('counts a song once however often it was favorited', () => {
    const twice = [
      favorite({ recordingMbid: 'mbid-a' }),
      favorite({ artist: 'Band', title: 'One' }),
    ];
    expect(
      planFavoritesImport(twice, find, new Set(), new Set()).add,
    ).toHaveLength(1);
  });
});

describe('when there is nothing to import', () => {
  const plan = (found: number, total: number) => ({
    add: [],
    found,
    total,
    unmatched: [],
  });

  it('says why', () => {
    expect(describeNothingToImport(plan(16, 16))).toBe(
      'All 16 of your ListenBrainz favorites are already in Favorites here.',
    );
    expect(describeNothingToImport(plan(2, 3))).toContain(
      '1 is not in your library',
    );
    expect(describeNothingToImport(plan(0, 0))).toContain('no favorites');
    expect(describeNothingToImport(plan(0, 4))).toContain('None of your 4');
  });
});
