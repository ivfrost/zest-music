import { describe, expect, it } from 'vitest';
import { HINTS, nextHint } from './hints';

describe('nextHint', () => {
  it('gives each hint once, in order', () => {
    expect(nextHint([], '/songs')?.id).toBe('similar-songs');
    expect(nextHint(['similar-songs'], '/songs')?.id).toBe('locate-song');
    expect(
      nextHint(
        HINTS.map(hint => hint.id),
        '/songs',
      ),
    ).toBeNull();
  });

  it('keeps the similar songs hint to the Songs tab', () => {
    expect(nextHint([], '/albums')?.id).toBe('locate-song');
  });
});
