import { describe, expect, it } from 'vitest';
import { nextTarget, previousTarget, skipControls } from './skipControls';

describe('skip controls', () => {
  it('moves the target on every tap', () => {
    let index: number | null = 0;
    for (let tap = 0; tap < 4; tap += 1) {
      index = nextTarget(index ?? 0, 10, 'off');
    }
    expect(index).toBe(4);
    // Each tap back lands on a track still loading, so at position 0.
    for (let tap = 0; tap < 3; tap += 1) {
      index = previousTarget(index ?? 0, 0);
    }
    expect(index).toBe(1);
  });

  it('restarts from 3 seconds in, and on the first track', () => {
    expect(previousTarget(4, 2.9)).toBe(3);
    expect(previousTarget(4, 3)).toBeNull();
    expect(previousTarget(0, 0)).toBeNull();
    expect(previousTarget(-1, 0)).toBeNull();
  });

  it('wraps forward only when repeating all', () => {
    expect(nextTarget(9, 10, 'off')).toBeNull();
    expect(nextTarget(9, 10, 'one')).toBeNull();
    expect(nextTarget(9, 10, 'all')).toBe(0);
  });

  it('enables the buttons from the queue and repeat alone', () => {
    expect(skipControls(0, 3, 'off')).toEqual({
      canSkipPrevious: true,
      canSkipNext: true,
    });
    expect(skipControls(2, 3, 'off').canSkipNext).toBe(false);
    expect(skipControls(2, 3, 'all').canSkipNext).toBe(true);
    expect(skipControls(-1, 0, 'all')).toEqual({
      canSkipPrevious: false,
      canSkipNext: false,
    });
  });
});
