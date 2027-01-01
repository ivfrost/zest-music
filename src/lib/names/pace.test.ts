import { describe, expect, it } from 'vitest';
import { nextWait, shouldRemind } from './pace';

const DAY = 24 * 60 * 60 * 1000;

describe('nextWait', () => {
  it('goes little by little while there is work', () => {
    expect(nextWait(0, true)).toBe(120_000);
  });

  it('looks again much later when there is none', () => {
    expect(nextWait(0, false)).toBe(1_800_000);
  });

  it('doubles after a failure', () => {
    expect([1, 2].map(n => nextWait(n, true))).toEqual([240_000, 480_000]);
  });

  it('gives up for the session after three in a row', () => {
    expect(nextWait(3, true)).toBeNull();
    expect(nextWait(4, false)).toBeNull();
  });
});

describe('shouldRemind', () => {
  it('reminds at most once a week', () => {
    expect(shouldRemind(10 * DAY, null)).toBe(true);
    expect(shouldRemind(10 * DAY, 4 * DAY)).toBe(false);
    expect(shouldRemind(11 * DAY, 4 * DAY)).toBe(true);
  });
});
