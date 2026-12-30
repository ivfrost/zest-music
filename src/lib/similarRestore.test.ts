import { buildRestoredQueue } from '@/lib/similarRestore';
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
  it('continues from the current song when the old queue has it', () => {
    const result = buildRestoredQueue(snapshot(), {
      ...similar,
      order: ['b', 'd'],
      currentIndex: 1,
    });
    expect(result).toEqual({ ...snapshot(), currentIndex: 3 });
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
    expect(result.order).toEqual(['c', 'a', 'y', 'd', 'b']);
    expect(result.queue).toEqual(['a', 'y', 'b', 'c', 'd']);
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
