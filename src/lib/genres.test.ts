import {
  ID3_GENRE_NAMES,
  genreParent,
  genreSubfamily,
  normalizeGenre,
  normalizeGenres,
  parseStoredGenres,
  serializeGenres,
} from '@/lib/genres';
import { describe, expect, it } from 'vitest';

describe('genre normalization', () => {
  it('maps numeric ID3 genres and parenthesized forms', () => {
    expect(ID3_GENRE_NAMES[17]).toBe('Rock');
    expect(normalizeGenre('17')).toBe('rock');
    expect(normalizeGenre('(17)')).toBe('rock');
    expect(normalizeGenre('0')).toBe('blues');
    expect(normalizeGenre('127')).toBe('drum & bass');
    expect(normalizeGenre('(131)')).toBe('indie');
    expect(normalizeGenre('(17)Rock')).toBe('rock');
    expect(normalizeGenre('999')).toBeNull();
  });

  it('normalizes text and deduplicates', () => {
    expect(
      normalizeGenres(['  Rock  ', 'rock', 'ALT  Rock', '', '(8)']),
    ).toEqual(['rock', 'alt rock', 'jazz']);
  });

  it('groups related genres into tiers', () => {
    expect(genreSubfamily('metalcore')).toBe(genreSubfamily('post-hardcore'));
    expect(genreSubfamily('metalcore')).toBe(
      genreSubfamily('melodic hardcore'),
    );
    expect(genreSubfamily('metalcore')).toBe(genreSubfamily('deathcore'));
    expect(genreSubfamily('metalcore')).not.toBe(genreSubfamily('black metal'));
    expect(genreParent('metalcore')).toBe('metal');
    expect(genreParent('black metal')).toBe('metal');
    expect(genreSubfamily('hip-hop')).toBe(genreSubfamily('rap'));
    expect(genreSubfamily('rap')).toBe(genreSubfamily('trap'));
    expect(genreSubfamily('trap')).toBe(genreSubfamily('cloud rap'));
    expect(genreSubfamily('hip-hop')).not.toBe(genreSubfamily('country'));
    expect(genreSubfamily('metal')).toBeNull();
    expect(genreSubfamily('rock')).toBeNull();
  });

  it('serializes and parses stored genre JSON safely', () => {
    const stored = serializeGenres(['Rock', '(17)', 'Jazz']);
    expect(stored).toBe('["rock","jazz"]');
    expect(parseStoredGenres(stored)).toEqual(['rock', 'jazz']);
    expect(parseStoredGenres('not json')).toEqual([]);
    expect(parseStoredGenres(null)).toEqual([]);
  });
});
