import { describe, expect, it } from 'vitest';
import { artistMatchKey } from './musicMetadata';
import {
  artistSource,
  releaseWithArtists,
  resolveNames,
  suggestNames,
  uploadDate,
  videoSite,
  videoSiteFromName,
} from './songNames';

const URL = 'https://www.youtube.com/watch?v=aB3_dE-6hIj';

describe('videoSiteFromName', () => {
  it('reads the video ID a downloader puts at the end', () => {
    expect(videoSiteFromName('Boats [aB3_dE-6hIj].opus')).toBe('YouTube');
    expect(videoSiteFromName('Boats [sKMcabgUD9s] (1).m4a')).toBe('YouTube');
  });

  it('ignores bracketed words and other places', () => {
    for (const name of [
      'Boats [Remastered1].opus',
      'Boats [INSTRUMENTAL].opus',
      'Boats [Radio Edit].opus',
      '[aB3_dE-6hIj] Boats.opus',
      'Boats.opus',
    ]) {
      expect(videoSiteFromName(name)).toBeNull();
    }
  });
});

describe('videoSite', () => {
  it.each([
    URL,
    'https://youtu.be/aB3_dE-6hIj',
    'https://music.youtube.com/watch?v=aB3_dE-6hIj',
  ])('names YouTube for %s', url => {
    expect(videoSite([url])).toBe('YouTube');
  });

  it('ignores a link inside a longer comment and other sites', () => {
    expect(
      videoSite([`See ${URL} for more`, 'https://example.org/a']),
    ).toBeNull();
  });
});

describe('uploadDate', () => {
  it('reads both date forms', () => {
    expect(uploadDate('20241130')).toBe('2024-11-30');
    expect(uploadDate('2024-11-30')).toBe('2024-11-30');
  });

  it('rejects a bare year', () => {
    expect(uploadDate('2024')).toBeNull();
  });
});

describe('artistSource', () => {
  it('tells a channel from a tagged artist', () => {
    const base = { artists: ['Some Channel'], albumArtists: [], album: null };
    expect(artistSource(base, 'YouTube')).toBe('download');
    expect(artistSource({ ...base, album: 'Tides' }, 'YouTube')).toBe('tag');
    expect(artistSource(base, null)).toBe('tag');
    expect(artistSource({ ...base, artists: [] }, null)).toBeNull();
  });
});

describe('resolveNames', () => {
  const accepted = { artist: 'Mira Vale', title: 'Paper Boats' };

  it('fills a file without tags from an accepted row', () => {
    expect(
      resolveNames(
        { title: null, artists: [], albumArtists: [] },
        'Mira Vale - Paper Boats (HD).m4a',
        null,
        accepted,
      ),
    ).toEqual({
      title: 'Paper Boats',
      artists: ['Mira Vale'],
      albumArtists: [],
    });
  });

  it('keeps the file name without an accepted row', () => {
    expect(
      resolveNames(
        { title: null, artists: [], albumArtists: [] },
        'Mira Vale - Paper Boats.m4a',
        null,
        null,
      ),
    ).toEqual({
      title: 'Mira Vale - Paper Boats',
      artists: [],
      albumArtists: [],
    });
  });

  it('replaces a channel but never a tagged artist', () => {
    const tags = {
      title: 'Mira Vale - Paper Boats',
      artists: ['Some Channel'],
      albumArtists: [],
    };
    expect(resolveNames(tags, 'x.opus', 'download', accepted).artists).toEqual([
      'Mira Vale',
    ]);
    expect(resolveNames(tags, 'x.opus', 'tag', accepted)).toEqual({
      title: 'Mira Vale - Paper Boats',
      artists: ['Some Channel'],
      albumArtists: [],
    });
  });
});

describe('suggestNames', () => {
  const row = (uri: string, fileName: string, extra = {}) => ({
    uri,
    fileName,
    tagTitle: null,
    artistSource: null,
    ...extra,
  });
  const known = new Map([[artistMatchKey('Mira Vale'), 'Mira Vale']]);

  it('lists splittable songs without a tagged artist, unhandled ones only', () => {
    const rows = [
      row('a', 'mira vale - Boats.m4a'),
      row('b', 'Boats.m4a'),
      row('c', 'Oto Ren - Tides.m4a', { artistSource: 'tag' }),
      row('d', 'Oto Ren - Kites.m4a'),
      row('e', 'x.opus', {
        artistSource: 'download',
        tagTitle: 'Oto Ren - Lamps',
      }),
    ];
    expect(suggestNames(rows, known, new Set(['d']))).toEqual([
      {
        uri: 'a',
        fileName: 'mira vale - Boats.m4a',
        artist: 'Mira Vale',
        title: 'Boats',
      },
      {
        uri: 'e',
        fileName: 'x.opus',
        artist: 'Oto Ren',
        title: 'Lamps',
      },
    ]);
  });
});

describe('releaseWithArtists', () => {
  const links = [
    { releaseId: 'shared', artistId: 'a' },
    { releaseId: 'shared', artistId: 'b' },
    { releaseId: 'only-a', artistId: 'a' },
  ];

  it('reuses only a release with exactly these artists', () => {
    expect(releaseWithArtists(links, ['a'])).toBe('only-a');
    expect(releaseWithArtists(links, ['b', 'a'])).toBe('shared');
    expect(releaseWithArtists(links, ['b'])).toBeNull();
  });
});
