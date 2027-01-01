import { describe, expect, it } from 'vitest';
import { sameAcrossScripts } from './romanize';

describe('sameAcrossScripts', () => {
  it('matches a Latin spelling of a Cyrillic title', () => {
    expect(sameAcrossScripts('Belaya Reka', 'Белая река')).toBe(true);
    expect(sameAcrossScripts('Белая река', 'belaja reka')).toBe(true);
    expect(sameAcrossScripts('Khorosho Yesli', 'Хорошо если')).toBe(true);
  });

  it('keeps different titles apart', () => {
    expect(sameAcrossScripts('Belaya Doroga', 'Белая река')).toBe(false);
  });

  it('compares only across the two alphabets', () => {
    expect(sameAcrossScripts('Boats', 'Boats')).toBe(false);
    expect(sameAcrossScripts('', 'ь')).toBe(false);
  });
});
