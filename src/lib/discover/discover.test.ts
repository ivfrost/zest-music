import { createRequire } from 'node:module';
import type { Recommendation, SqlDatabase } from '@/lib/listenbrainz/store';
import { describe, expect, it } from 'vitest';
import { createLinkFinder } from './links';
import { createMatcher } from './matching';
import { DISCOVER_SCHEMA, createDiscoverStore } from './store';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const item: Recommendation = {
  recordingMbid: 'rec',
  score: 1,
  title: 'Song',
  artist: 'A feat. B',
  firstArtist: 'A',
  release: 'Album',
  releaseMbid: 'rel',
  artistMbid: 'art',
  year: 2020,
};

function memoryStore() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(DISCOVER_SCHEMA);
  const db: SqlDatabase = {
    runSync: (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllSync: (sql, ...params) => sqlite.prepare(sql).all(...params),
    getFirstSync: (sql, ...params) =>
      sqlite.prepare(sql).get(...params) ?? null,
  };
  return createDiscoverStore(db);
}

function finder(relations: Record<string, unknown[]> | 'offline') {
  const requests: string[] = [];
  const waits: number[] = [];
  const find = createLinkFinder({
    fetch: async url => {
      requests.push(url);
      if (relations === 'offline') throw new TypeError('offline');
      const entity = url.includes('/release/') ? 'release' : 'artist';
      return new Response(
        JSON.stringify({ relations: relations[entity] ?? [] }),
      );
    },
    userAgent: 'test',
    now: () => 0,
    sleep: async ms => {
      waits.push(ms);
    },
    cache: memoryStore(),
  });
  return { find, requests, waits };
}

const relation = (type: string, resource: string) => ({
  type,
  url: { resource },
});

describe('matching', () => {
  const song = {
    songId: '1',
    title: 'song',
    artists: ['a'],
    recordingMbid: null,
  };

  it('prefers the MusicBrainz ID, then falls back to names', () => {
    const find = createMatcher([
      song,
      { ...song, songId: '2', title: 'Other', recordingMbid: 'rec' },
    ]);
    expect(find(item)).toBe('2');
    expect(createMatcher([song])(item)).toBe('1');
  });

  it('does not match a different artist', () => {
    expect(createMatcher([{ ...song, artists: ['C'] }])(item)).toBeNull();
  });
});

describe('wishlist', () => {
  it('moves an item to matched once it is in the library', () => {
    const store = memoryStore();
    store.save('wishlist', item, 1);
    expect(store.matchWishlist(() => null)).toBe(0);
    expect(store.matchWishlist(() => 'song-1')).toBe(1);
    expect(store.list('wishlist')).toEqual([]);
    expect(store.list('matched')[0]?.songId).toBe('song-1');
  });
});

describe('Find it', () => {
  it('makes no request until called', () => {
    expect(finder({}).requests).toEqual([]);
  });

  it('asks again when MusicBrainz is busy', async () => {
    let calls = 0;
    const find = createLinkFinder({
      fetch: async () => {
        calls += 1;
        return calls < 3
          ? new Response('', { status: 503 })
          : new Response(JSON.stringify({ relations: [] }));
      },
      userAgent: 'test',
      now: () => 0,
      sleep: async () => {},
      queue: async () => {},
      cache: memoryStore(),
    });
    expect((await find({ ...item, artistMbid: null })).failed).toBe(false);
    expect(calls).toBe(3);
  });

  it('uses release links, caches them and keeps fallbacks', async () => {
    const t = finder({
      release: [
        relation('purchase for download', 'https://store.example/x'),
        relation('discogs', 'https://discogs.com/x'),
      ],
    });
    const first = await t.find(item);
    await t.find(item);
    expect(t.requests).toHaveLength(1);
    expect(first.links.map(link => link.label)).toEqual([
      'store.example',
      'Search Bandcamp',
      'MusicBrainz page',
    ]);
  });

  it('asks about the artist next, one request per second', async () => {
    const t = finder({
      artist: [relation('bandcamp', 'https://a.bandcamp.com/')],
    });
    const result = await t.find(item);
    expect(t.requests).toHaveLength(2);
    expect(t.waits).toEqual([1100]);
    expect(result.links[0]?.label).toBe('a.bandcamp.com');
  });

  it('reports a failure and does not cache it', async () => {
    const t = finder('offline');
    expect((await t.find(item)).failed).toBe(true);
    await t.find(item);
    expect(t.requests).toHaveLength(4);
  });
});
