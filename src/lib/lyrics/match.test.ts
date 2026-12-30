import { findMatchingLine, foldLyric } from '@/lib/lyrics/match';
import { describe, expect, it } from 'vitest';

const lines = (...texts: string[]) =>
  texts.map(text => ({ timeSeconds: null, text }));

describe('foldLyric', () => {
  it('treats punctuation that separates words as a space', () => {
    expect(foldLyric('Go!')).toBe('go');
    expect(foldLyric('wait—what...now')).toBe('wait what now');
    expect(foldLyric('Café, señor')).toBe('cafe senor');
  });

  it('keeps stylized letters and drops apostrophes', () => {
    expect(foldLyric('P!nk don’t')).toBe('pink dont');
  });
});

describe('findMatchingLine', () => {
  it('returns the line where a phrase across lines starts', () => {
    expect(
      findMatchingLine(
        lines('Hello darkness', 'my old friend'),
        'darkness my old',
      ),
    ).toBe(0);
  });

  it('matches from the start of a word only', () => {
    expect(findMatchingLine(lines('a cat', 'the cathedral'), 'cathed')).toBe(1);
    expect(findMatchingLine(lines('concat'), 'cat')).toBeNull();
  });

  it('skips lines that fold to nothing', () => {
    expect(findMatchingLine(lines('one', '♪', 'two'), 'one two')).toBe(0);
    expect(findMatchingLine(lines('♪', 'two'), 'two')).toBe(1);
  });
});
