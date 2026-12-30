import { currentLineIndex } from '@/lib/lyrics/position';
import { describe, expect, it } from 'vitest';

const lines = [2, 5, 9].map(timeSeconds => ({ timeSeconds, text: 'x' }));

describe('currentLineIndex', () => {
  it('is -1 before the first line', () => {
    expect(currentLineIndex(lines, 0)).toBe(-1);
  });

  it('is the last line that has started', () => {
    expect(currentLineIndex(lines, 2)).toBe(0);
    expect(currentLineIndex(lines, 8.9)).toBe(1);
    expect(currentLineIndex(lines, 300)).toBe(2);
  });

  it('is -1 for untimed lyrics', () => {
    expect(currentLineIndex([{ timeSeconds: null, text: 'x' }], 10)).toBe(-1);
  });
});
