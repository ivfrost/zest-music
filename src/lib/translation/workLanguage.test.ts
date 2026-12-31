import { describe, expect, it } from 'vitest';
import { createWorkLanguageFinder } from './workLanguage';

const finder = (status: number, ...languages: string[][]) =>
  createWorkLanguageFinder({
    fetch: async () =>
      new Response(
        JSON.stringify({
          relations: languages.map(list => ({
            type: 'performance',
            work: { languages: list },
          })),
        }),
        { status },
      ),
    userAgent: 'test',
    queue: async () => {},
  });

describe('MusicBrainz work language', () => {
  it('reads the one language of the work', async () => {
    expect(await finder(200, ['rus'])('rec')).toBe('ru');
  });

  it('gives none for several, unknown or no lyrics', async () => {
    expect(await finder(200, ['rus', 'eng'])('rec')).toBeNull();
    expect(await finder(200, ['zxx'])('rec')).toBeNull();
    expect(await finder(200)('rec')).toBeNull();
    expect(await finder(404)('rec')).toBeNull();
  });

  it('throws when MusicBrainz is busy, so nothing is remembered', async () => {
    await expect(finder(503)('rec')).rejects.toThrow();
  });
});
