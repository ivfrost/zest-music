import { fetchArtistImage } from '@/lib/artistImages';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const preferences = {
  artistImages: 'off' as 'off' | 'wikimedia',
};

vi.mock('@/lib/preferences', () => ({
  getPreferences: () => preferences,
  subscribeToPreferences: () => () => {},
}));

const stored = vi.hoisted(() => ({ cache: null as string | null }));

vi.mock('@/lib/storage', () => ({
  STORAGE_KEYS: { artistImages: '@test/artistImages' },
  storage: {
    getItem: async () => stored.cache,
    setItem: async () => {},
  },
}));

vi.mock('react-native', () => ({ PixelRatio: { get: () => 2 } }));

vi.mock('expo-file-system', () => ({
  Directory: class {
    exists = true;
    create() {}
  },
  File: class {
    static async downloadFileAsync() {}
    exists = false;
    uri = 'file:///document/picture.jpg';
    delete() {}
    move() {}
  },
  Paths: { document: 'file:///document' },
}));

describe('artist image network gate', () => {
  beforeEach(() => {
    preferences.artistImages = 'off';
  });

  it('makes no request before artist images are opted in', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchArtistImage({ id: 'artist-1', name: 'Artist', musicBrainzId: null }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('attempts a request only after artist images are enabled', async () => {
    preferences.artistImages = 'wikimedia';
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchArtistImage({ id: 'artist-2', name: 'Artist', musicBrainzId: null }),
    ).rejects.toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });

  // Last: the fake clock leaves the shared request queue ahead of time.
  it('retries a busy MusicBrainz three times', async () => {
    preferences.artistImages = 'wikimedia';
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    const failed = expect(
      fetchArtistImage({ id: 'artist-3', name: 'Artist', musicBrainzId: null }),
    ).rejects.toThrow('503');
    await vi.advanceTimersByTimeAsync(60_000);
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(4);

    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

type Claim = { rank: string; file: string };

/** Answers Wikidata, Wikipedia and Commons the way the lookup asks for them. */
function fakeWikimedia({
  claims = [],
  wikis = {},
  musicBrainzLinks,
}: {
  claims?: Claim[];
  wikis?: Record<string, string>;
  /** Set when Wikidata does not know the artist's MusicBrainz id. */
  musicBrainzLinks?: { type: string; url: string }[];
}) {
  return vi.fn(async (input: string) => {
    const url = new URL(input);
    const action = url.searchParams.get('action');
    const json = (body: unknown) => new Response(JSON.stringify(body));

    if (url.searchParams.get('list') === 'search') {
      const search = musicBrainzLinks ? [] : [{ title: 'Q1' }];
      return json({ query: { search } });
    }
    if (url.searchParams.get('inc') === 'url-rels') {
      return json({
        relations: musicBrainzLinks?.map(({ type, url: resource }) => ({
          type,
          url: { resource },
        })),
      });
    }
    if (action === 'wbgetclaims') {
      return json({
        claims: {
          P18: claims.map(({ rank, file }) => ({
            rank,
            mainsnak: { datavalue: { value: file } },
          })),
        },
      });
    }
    if (action === 'wbgetentities') {
      const sitelinks = Object.fromEntries(
        Object.keys(wikis).map(site => [site, { title: 'Band' }]),
      );
      return json({ entities: { Q1: { sitelinks } } });
    }
    if (url.hostname.endsWith('.wikipedia.org')) {
      const site = `${url.hostname.split('.')[0]}wiki`;
      return json({ query: { pages: [{ pageimage: wikis[site] }] } });
    }
    const file = url.searchParams.get('titles')?.replace('File:', '');
    return json({
      query: {
        pages: [
          {
            imageinfo: [
              {
                descriptionurl: `https://commons.wikimedia.org/wiki/File:${file}`,
                extmetadata: { LicenseShortName: { value: 'CC0' } },
              },
            ],
          },
        ],
      },
    });
  });
}

describe('choosing an artist photo', () => {
  beforeEach(() => {
    vi.resetModules();
    stored.cache = null;
    preferences.artistImages = 'wikimedia';
    vi.unstubAllGlobals();
  });

  async function pictureFor(wikimedia: Parameters<typeof fakeWikimedia>[0]) {
    vi.stubGlobal('fetch', fakeWikimedia(wikimedia));
    const { fetchArtistImage } = await import('@/lib/artistImages');
    const image = await fetchArtistImage({
      id: 'band',
      name: 'Band',
      musicBrainzId: 'mbid',
    });
    return image?.credit.page.split('File:')[1] ?? null;
  }

  it('takes the preferred Wikidata photo over the first one', async () => {
    await expect(
      pictureFor({
        claims: [
          { rank: 'normal', file: 'Old.jpg' },
          { rank: 'preferred', file: 'Current.jpg' },
        ],
      }),
    ).resolves.toBe('Current.jpg');
  });

  it('falls back to the free Wikipedia photo, English first', async () => {
    await expect(
      pictureFor({ wikis: { dewiki: 'German.jpg', enwiki: 'English.jpg' } }),
    ).resolves.toBe('English.jpg');
  });

  it('skips a Wikipedia logo or signature', async () => {
    await expect(
      pictureFor({
        wikis: {
          enwiki: 'Band_sig.svg',
          ptwiki: 'Band_(duo)_logo.jpg',
          dewiki: 'Band_live.jpg',
        },
      }),
    ).resolves.toBe('Band_live.jpg');
  });

  it('follows the MusicBrainz link to Wikidata', async () => {
    await expect(
      pictureFor({
        musicBrainzLinks: [
          { type: 'wikidata', url: 'https://www.wikidata.org/wiki/Q1' },
        ],
        claims: [{ rank: 'normal', file: 'Linked.jpg' }],
      }),
    ).resolves.toBe('Linked.jpg');
  });

  it('takes the Commons photo MusicBrainz links to', async () => {
    await expect(
      pictureFor({
        musicBrainzLinks: [
          {
            type: 'image',
            url: 'https://commons.wikimedia.org/wiki/File:Caf%C3%A9_band.jpg',
          },
        ],
      }),
    ).resolves.toBe('Café_band.jpg');
  });

  it('looks again for an artist an older version found nothing for', async () => {
    const now = Date.now();
    stored.cache = JSON.stringify({
      band: { image: null, fetchedAt: now, lastSeenAt: now },
    });
    const { readCachedArtistImages } = await import('@/lib/artistImages');

    const cached = await readCachedArtistImages([
      { id: 'band', name: 'Band', musicBrainzId: null },
    ]);

    expect(cached.has('band')).toBe(false);
  });
});

describe('a busy service', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.unstubAllGlobals();
    stored.cache = null;
    preferences.artistImages = 'wikimedia';
  });

  const band = { id: 'band', name: 'Band', musicBrainzId: 'mbid' };

  /** Turns the first `busy` requests away, then answers. */
  function busyFor(busy: number) {
    const answer = fakeWikimedia({
      claims: [{ rank: 'normal', file: 'Band.jpg' }],
    });
    let calls = 0;
    const fetchMock = vi.fn(async (url: string) =>
      calls++ < busy ? new Response('', { status: 503 }) : answer(url),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('tries the same artist again after a pause', async () => {
    // Two turned away: the request and its one quick retry.
    busyFor(2);
    const images = await import('@/lib/artistImages');

    const found = images.fetchArtistImageWhenFree(band, () => false);
    await vi.advanceTimersByTimeAsync(120_000);

    await expect(found).resolves.toMatchObject({ kind: 'local' });
    vi.useRealTimers();
  });

  it('waits twice as long each time it is turned away', async () => {
    const images = await import('@/lib/artistImages');
    const busy = new Error('Request failed with status 503');

    images.noteFetchFailure(busy);
    expect(images.fetchPauseRemaining()).toBe(30_000);
    images.noteFetchFailure(busy);
    expect(images.fetchPauseRemaining()).toBe(60_000);
    vi.useRealTimers();
  });

  it('gives up after a few tries', async () => {
    const fetchMock = busyFor(Number.POSITIVE_INFINITY);
    const images = await import('@/lib/artistImages');

    const failed = expect(
      images.fetchArtistImageWhenFree(band, () => false),
    ).rejects.toThrow('503');
    await vi.advanceTimersByTimeAsync(3_600_000);

    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(8);
    vi.useRealTimers();
  });
});
