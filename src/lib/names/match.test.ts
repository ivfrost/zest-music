import { describe, expect, it } from 'vitest';
import { createNameFinder } from './match';

const release = (
  title: string,
  type: string,
  { date = '2011', secondary = [] as string[], status = 'Official' } = {},
) => ({
  title,
  status,
  date,
  'release-group': {
    id: `group-${title}`,
    'primary-type': type,
    'secondary-types': secondary,
  },
});

const recording = (
  title: string,
  artists: [string, string][],
  score = 100,
) => ({
  title,
  score,
  'first-release-date': '2011-05-02',
  releases: [release('Tides', 'Album')],
  'artist-credit': artists.map(([name, id], index) => ({
    name,
    joinphrase: index < artists.length - 1 ? ' & ' : '',
    artist: { id, name },
  })),
});

function finder(...replies: unknown[][]) {
  const urls: string[] = [];
  const find = createNameFinder({
    fetch: async url => {
      urls.push(decodeURIComponent(url));
      const recordings = replies[urls.length - 1] ?? [];
      return new Response(JSON.stringify({ recordings }));
    },
    userAgent: 'test',
    queue: async () => {},
  });
  return { find, urls };
}

const on = (...releases: ReturnType<typeof release>[]) => ({
  ...recording('Boats', [['Mira', 'id-1']]),
  releases,
});

describe('createNameFinder', () => {
  it('finds a band that MusicBrainz lists with "The"', async () => {
    const { find } = finder([recording('Boats', [['The Mira', 'id-1']])]);
    expect(await find('Mira', 'Boats')).toMatchObject({ artist: 'The Mira' });
  });

  it('finds a Cyrillic title by artist and keeps the file spelling', async () => {
    const { find, urls } = finder(
      [],
      [],
      [
        recording('Другая', [['Mira', 'id-1']]),
        recording('Белая река', [['Mira', 'id-1']]),
      ],
    );
    expect(await find('Mira', 'Belaya Reka')).toMatchObject({
      artist: 'Mira',
      title: 'Belaya Reka',
      album: 'Tides',
    });
    expect(urls[2]).toContain('artist:"Mira"');
    expect(urls[2]).not.toContain('recording:');
  });

  it('takes the first album the band released, not a compilation', async () => {
    const { find } = finder([
      on(
        release('Best Of', 'Album', {
          date: '2001',
          secondary: ['Compilation'],
        }),
      ),
      on(
        release('Boats EP', 'EP', { date: '2009' }),
        release('Reissue', 'Album', { date: '2020' }),
        release('Harbour', 'Album', { date: '2010-03-01' }),
        release('Bootleg', 'Album', { date: '2002', status: 'Bootleg' }),
      ),
    ]);
    expect(await find('Mira', 'Boats')).toMatchObject({
      album: 'Harbour',
      releaseGroupMbid: 'group-Harbour',
    });
  });

  it('names no album when it is only on compilations', async () => {
    const { find } = finder([
      on(release('Mix', 'Album', { secondary: ['Compilation'] })),
    ]);
    expect(await find('Mira', 'Boats')).toMatchObject({
      album: null,
      releaseGroupMbid: null,
    });
  });

  it('confirms a name and takes the published spelling', async () => {
    const { find } = finder([
      recording('Paper Boats', [['Mira Vale', 'id-1']]),
    ]);
    expect(await find('mira vale', 'paper boats')).toEqual({
      artist: 'Mira Vale',
      artistMbid: 'id-1',
      title: 'Paper Boats',
      album: 'Tides',
      albumType: 'Album',
      releaseGroupMbid: 'group-Tides',
      firstReleased: '2011-05-02',
    });
  });

  it('matches through sanitized characters and keeps a suffix', async () => {
    const { find, urls } = finder([
      recording("Don't Wait", [["Mira's Band", 'id-1']]),
    ]);
    const match = await find('Mira_s Band', 'Don_t Wait (feat. Oto Ren)');
    expect(match?.artist).toBe("Mira's Band");
    expect(match?.title).toBe("Don't Wait (feat. Oto Ren)");
    expect(urls[0]).not.toContain('feat');
  });

  it('keeps a joint credit without a single artist id', async () => {
    const { find } = finder([
      recording('Boats', [
        ['Mira', 'id-1'],
        ['Oto', 'id-2'],
      ]),
    ]);
    const match = await find('Mira & Oto', 'Boats');
    expect(match).toMatchObject({ artist: 'Mira & Oto', artistMbid: null });
  });

  it('finds a reversed name on the second try', async () => {
    const { find, urls } = finder(
      [],
      [recording('Paper Boats', [['Mira Vale', 'id-1']])],
    );
    expect(await find('Paper Boats', 'Mira Vale')).toMatchObject({
      artist: 'Mira Vale',
      title: 'Paper Boats',
    });
    expect(urls).toHaveLength(2);
  });

  it('refuses a weak or different result', async () => {
    const weak = [recording('Paper Boats', [['Mira Vale', 'id-1']], 60)];
    const other = [recording('Paper Boats', [['Someone Else', 'id-9']])];
    expect(
      await finder(weak, other).find('Mira Vale', 'Paper Boats'),
    ).toBeNull();
  });

  it('waits longer each time MusicBrainz is busy, then gives up', async () => {
    const waits: number[] = [];
    const find = createNameFinder({
      fetch: async () =>
        new Response('', { status: 503, headers: { 'retry-after': '5' } }),
      userAgent: 'test',
      queue: async () => {},
      sleep: async ms => {
        waits.push(ms);
      },
    });
    await expect(find('Mira', 'Boats')).rejects.toThrow('503');
    expect(waits).toEqual([5000, 5000, 8000]);
  });

  it('tries again when MusicBrainz is busy', async () => {
    let calls = 0;
    const find = createNameFinder({
      fetch: async () => {
        calls += 1;
        if (calls === 1) return new Response('', { status: 503 });
        const recordings = [recording('Boats', [['Mira', 'id-1']])];
        return new Response(JSON.stringify({ recordings }));
      },
      userAgent: 'test',
      queue: async () => {},
      sleep: async () => {},
    });
    expect(await find('Mira', 'Boats')).toMatchObject({ artist: 'Mira' });
    expect(calls).toBe(2);
  });
});
