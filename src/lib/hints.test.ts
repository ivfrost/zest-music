import { describe, expect, it } from 'vitest';
import { HINTS, nextHint } from './hints';

describe('nextHint', () => {
  it('gives each hint once, in order', () => {
    expect(nextHint([])?.id).toBe('similar-songs');
    expect(nextHint(['similar-songs'])?.id).toBe('locate-song');
    expect(nextHint(HINTS.map(hint => hint.id))).toBeNull();
  });
});
