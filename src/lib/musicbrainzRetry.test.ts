import { describe, expect, it } from 'vitest';
import { busyDelay } from './musicbrainzRetry';

const busy = (retryAfter?: string) =>
  new Response('', {
    status: 503,
    headers: retryAfter ? { 'retry-after': retryAfter } : {},
  });

describe('busyDelay', () => {
  it('waits longer each time, then gives up', () => {
    expect([0, 1, 2, 3].map(n => busyDelay(busy(), n))).toEqual([
      2000,
      4000,
      8000,
      null,
    ]);
  });

  it('never asks sooner than the server says', () => {
    expect(busyDelay(busy('5'), 0)).toBe(5000);
    expect(busyDelay(busy('1'), 2)).toBe(8000);
    expect(busyDelay(busy('soon'), 0)).toBe(2000);
  });
});
