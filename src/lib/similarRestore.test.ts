import { generateSimilarBatch } from '@/lib/similarQueue';
import {
  buildRestoredQueue,
  similarHistory,
  similarInputs,
} from '@/lib/similarRestore';
import type { SimilaritySong } from '@/lib/similarity';
import type { QueueSnapshot } from '@/types/playback';
import { describe, expect, it } from 'vitest';

const snapshot = (overrides: Partial<QueueSnapshot> = {}): QueueSnapshot => ({
  currentRoute: '/songs',
  label: 'Songs',
  queue: ['a', 'b', 'c', 'd'],
  order: ['a', 'b', 'c', 'd'],
  currentIndex: 1,
  isShuffling: false,
  repeatMode: 'all',
  ...overrides,
});

const similar = {
  order: ['b', 'x', 'y', 'z'],
  currentIndex: 2,
  repeatMode: 'off' as const,
};

describe('buildRestoredQueue', () => {
  it('leaves out songs already played in similar mode', () => {
    const result = buildRestoredQueue(snapshot(), {
      ...similar,
      order: ['b', 'd', 'x'],
      currentIndex: 2,
    });
    expect(result.order).toEqual(['a', 'b', 'x', 'c']);
    expect(result.currentIndex).toBe(2);
  });

  it('puts what was next after a current song from the old queue', () => {
    const result = buildRestoredQueue(snapshot(), {
      ...similar,
      order: ['b', 'd'],
      currentIndex: 1,
    });
    expect(result.order).toEqual(['a', 'b', 'd', 'c']);
    expect(result.currentIndex).toBe(2);
  });

  it('keeps a similar pick playing, then resumes what was next', () => {
    const result = buildRestoredQueue(snapshot(), similar);
    expect(result.order).toEqual(['a', 'b', 'y', 'c', 'd']);
    expect(result.queue).toEqual(['a', 'b', 'y', 'c', 'd']);
    expect(result.currentIndex).toBe(2);
    expect(result.label).toBe('Songs');
  });

  it('keeps order a permutation of a shuffled queue', () => {
    const result = buildRestoredQueue(
      snapshot({ order: ['c', 'a', 'd', 'b'], isShuffling: true }),
      similar,
    );
    expect(result.order).toEqual(['c', 'a', 'y', 'd']);
    expect(result.queue).toEqual(['a', 'y', 'c', 'd']);
    expect(result.currentIndex).toBe(2);
  });

  it('drops the upcoming similar songs without an old queue', () => {
    expect(buildRestoredQueue(null, similar)).toEqual({
      currentRoute: '',
      label: '',
      queue: ['b', 'x', 'y'],
      order: ['b', 'x', 'y'],
      currentIndex: 2,
      isShuffling: false,
      repeatMode: 'off',
    });
  });
});

describe('similar picks', () => {
  const library: SimilaritySong[] = Array.from({ length: 40 }, (_, index) => ({
    id: `${index}`,
    title: `${index}`,
    uri: `${index}`,
    identityKey: `${index}`,
    artistIds: [`artist${index % 8}`],
    releaseId: `release${index}`,
    recordingMbid: null,
    genres: ['techno'],
    releaseYear: null,
    releaseType: null,
    favorite: false,
    playCount: index % 3,
    skipCount: 0,
    offeredCount: 0,
  }));

  const picks = (order: string[], currentIndex: number) => {
    const seedUri = order[currentIndex];
    const inputs = similarInputs(
      { order, currentIndex, isSimilar: false },
      seedUri,
    );
    let state = 7;
    return generateSimilarBatch({
      seed: library[Number(seedUri)],
      songs: library,
      recentIds: [],
      lockedExcludeIds: inputs.excludeUris,
      artistHistory: inputs.historyUris.map(uri => library[Number(uri)]),
      count: 10,
      rng: () => {
        state = (state * 31) % 101;
        return state / 101;
      },
    }).map(pick => pick.songId);
  };

  it('are identical with or without an old queue', () => {
    const wholeLibrary = library.map(song => song.uri);
    expect(picks(wholeLibrary, 5)).toEqual(picks(['5'], 0));
    expect(picks(wholeLibrary, 5)).toHaveLength(10);
  });

  it('keep only the current song of a normal queue', () => {
    expect(similarHistory(['a', 'b', 'c'], 1, false)).toEqual(['b']);
    expect(similarHistory(['a', 'b', 'c'], 1, true)).toEqual(['a', 'b']);
  });
});
