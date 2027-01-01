import { createRequire } from 'node:module';
import type { SqlDatabase } from '@/lib/listenbrainz/store';
import { createRequestQueue } from '@/lib/musicbrainzQueue';
import { describe, expect, it } from 'vitest';
import { createArtistNameFinder } from './artistName';
import { type TitleQuery, createTitleFinder } from './lookup';
import { isLatinTitle, scriptName } from './script';
import { ENGLISH_TITLE_SCHEMA, createTitleStore } from './store';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

// An invented four-track album.
const LENGTHS = [201400, 232500, 198400, 305900];
const RU = ['Бумажный город', 'Открой пустое окно', 'Река', 'Тихое утро'];
const EN = ['Paper City', 'Open the Empty Window', 'River', 'Quiet Morning'];

function release(
  id: string,
  language: string,
  titles: string[],
  lengths: (number | null)[] = LENGTHS,
  translatedFrom: string[] = [],
) {
  return {
    id,
    'text-representation': { language },
    media: [
      {
        position: 1,
        tracks: titles.map((title, i) => ({
          position: i + 1,
          title,
          length: lengths[i],
        })),
      },
    ],
    relations: translatedFrom.map(source => ({
      type: 'transl-tracklisting',
      direction: 'backward',
      release: { id: source },
    })),
  };
}

// Tagged `eng` on MusicBrainz, but the titles are Russian and it has no link.
const source = release('source', 'eng', RU);

function memoryStore() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(ENGLISH_TITLE_SCHEMA);
  const db: SqlDatabase = {
    runSync: (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllSync: (sql, ...params) => sqlite.prepare(sql).all(...params),
    getFirstSync: (sql, ...params) =>
      sqlite.prepare(sql).get(...params) ?? null,
  };
  return createTitleStore(db);
}

function setup(
  releases: ReturnType<typeof release>[],
  {
    consent = true,
    status = 200,
    busy = 0,
    search = [] as unknown[],
    total = 0,
  } = {},
) {
  const requests: string[] = [];
  const waits: number[] = [];
  const busyWaits: number[] = [];
  const clock = { now: 0 };
  const store = memoryStore();
  const find = createTitleFinder({
    fetch: async url => {
      requests.push(url);
      if (requests.length <= busy) return new Response('', { status: 503 });
      if (status !== 200) return new Response('', { status });
      const { pathname, searchParams } = new URL(url);
      let body: unknown;
      if (searchParams.has('query')) body = { releases: search };
      else if (searchParams.has('release-group')) {
        const offset = Number(searchParams.get('offset'));
        // Two to a page, as MusicBrainz shortens pages of long albums.
        body = {
          releases: releases.slice(offset, offset + 2),
          'release-count': total || releases.length,
        };
      } else {
        const id = pathname.split('/').pop();
        body = {
          ...releases.find(r => r.id === id),
          'release-group': { id: 'group' },
        };
      }
      return new Response(JSON.stringify(body));
    },
    userAgent: 'test',
    now: () => clock.now,
    queue: createRequestQueue(
      () => clock.now,
      async ms => {
        waits.push(ms);
      },
    ),
    hasConsent: () => consent,
    store,
    sleep: async ms => {
      busyWaits.push(ms);
    },
  });
  return { find, requests, waits, busyWaits, store, clock };
}

const query: TitleQuery = {
  key: 'river-key',
  releaseMbid: 'source',
  artist: 'Пример',
  album: 'Бумажный город',
  discNumber: 1,
  trackNumber: 3,
  durationSeconds: 198,
  albumTracks: LENGTHS.map((ms, i) => ({
    trackNumber: i + 1,
    durationSeconds: Math.round(ms / 1000),
  })),
};

const hit = (id: string, title = 'Бумажный город', artist = 'Пример') => ({
  id,
  title,
  score: 100,
  'artist-credit': [{ name: artist }],
  media: [{ 'track-count': 4 }],
});

describe('English title lookup', () => {
  it('finds the Пример title in another release of the group', async () => {
    const { find, store } = setup([source, release('en', 'eng', EN)]);
    expect(await find(query)).toEqual({ status: 'found', title: 'River' });
    expect(store.titles().get('river-key')).toBe('River');
  });

  it('never accepts Cyrillic titles from a release marked eng', async () => {
    const { find } = setup([source]);
    expect(await find(query)).toEqual({ status: 'none' });
  });

  it('rejects a transliteration', async () => {
    const { find } = setup([
      source,
      release('tr', 'rus', ['a', 'b', 'Reka', 'd']),
    ]);
    expect(await find(query)).toEqual({ status: 'none' });
  });

  it('rejects a different track count', async () => {
    const { find } = setup([
      source,
      release('en', 'eng', [...EN, 'Extra'], [...LENGTHS, 211000]),
    ]);
    expect(await find(query)).toEqual({ status: 'none' });
  });

  it('rejects a reordered tracklist', async () => {
    const order = [0, 2, 1, 3];
    const { find } = setup([
      source,
      release(
        'en',
        'eng',
        order.map(i => EN[i]),
        order.map(i => LENGTHS[i]),
      ),
    ]);
    expect(await find(query)).toEqual({ status: 'none' });
  });

  it('allows the few seconds that pressings differ by', async () => {
    const { find } = setup([
      source,
      release(
        'en',
        'eng',
        EN,
        LENGTHS.map(ms => ms + 2500),
      ),
    ]);
    expect((await find(query)).status).toBe('found');
  });

  it('rejects a candidate with unknown durations', async () => {
    const { find } = setup([
      source,
      release('en', 'eng', EN, [null, null, null, null]),
    ]);
    expect(await find(query)).toEqual({ status: 'none' });
  });

  it('guards against a wrong release tag', async () => {
    const { find } = setup([source, release('en', 'eng', EN)]);
    expect(await find({ ...query, durationSeconds: 150 })).toEqual({
      status: 'none',
    });
  });

  it('gives no result when candidates disagree evenly', async () => {
    const { find } = setup([
      source,
      release('a', 'eng', EN),
      release('b', 'eng', ['x', 'y', 'The River', 'z']),
    ]);
    expect(await find(query)).toEqual({ status: 'none' });
  });

  it('prefers the linked translation over an unlinked one', async () => {
    const { find } = setup([
      source,
      release('a', 'eng', EN, LENGTHS, ['source']),
      release('b', 'eng', ['x', 'y', 'The River', 'z']),
    ]);
    expect(await find(query)).toEqual({ status: 'found', title: 'River' });
  });

  it('treats punctuation and case differences as agreement', async () => {
    const { find } = setup([
      source,
      release('a', 'eng', ['a', 'b', 'It’s River', 'd']),
      release('b', 'eng', ['a', 'b', "it's river", 'd']),
    ]);
    expect((await find(query)).status).toBe('found');
  });

  it('caches a miss until it expires', async () => {
    const { find, requests, clock } = setup([source]);
    await find(query);
    const sent = requests.length;
    expect(await find(query)).toEqual({ status: 'none' });
    expect(requests).toHaveLength(sent);
    clock.now = 31 * 24 * 60 * 60 * 1000;
    await find(query);
    expect(requests.length).toBeGreaterThan(sent);
  });

  it('retries one 503', async () => {
    const { find } = setup([source, release('en', 'eng', EN)], { busy: 1 });
    expect((await find(query)).status).toBe('found');
  });

  it('waits longer each time it is busy, then fails', async () => {
    const { find, busyWaits } = setup([source], { status: 503 });
    expect(await find(query)).toEqual({ status: 'failed' });
    expect(busyWaits).toEqual([2000, 4000, 8000]);
  });

  it('does not cache a 503 as a miss', async () => {
    const { find, store } = setup([source], { status: 503 });
    expect(await find(query)).toEqual({ status: 'failed' });
    expect(store.get('river-key', 0)).toBeNull();
  });

  it('sends nothing before consent', async () => {
    const { find, requests } = setup([source], { consent: false });
    expect(await find(query)).toEqual({ status: 'needs-consent' });
    expect(requests).toEqual([]);
  });

  it('spaces requests at least a second apart', async () => {
    const { find, requests, waits } = setup([source, release('en', 'eng', EN)]);
    await find(query);
    expect(requests).toHaveLength(2);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThanOrEqual(1000);
  });

  it('searches by artist and album without an MBID', async () => {
    const { find, requests } = setup([source, release('en', 'eng', EN)], {
      search: [hit('source')],
    });
    expect(await find({ ...query, releaseMbid: null })).toEqual({
      status: 'found',
      title: 'River',
    });
    expect(requests[0]).toContain('query=');
  });

  it.each([
    ['another artist', hit('source', 'Бумажный город', 'Someone Else')],
    ['a longer album title', hit('source', 'Бумажный город (Live)')],
  ])('ignores a search hit with %s', async (_name, found) => {
    const { find, requests } = setup([source], { search: [found] });
    expect(await find({ ...query, releaseMbid: null })).toEqual({
      status: 'none',
    });
    expect(requests).toHaveLength(1);
  });

  it('tries the next search hit when durations differ', async () => {
    const remaster = release('remaster', 'rus', RU, [1000, 2000, 198400, 3000]);
    const { find } = setup([remaster, source, release('en', 'eng', EN)], {
      search: [hit('remaster'), hit('source')],
    });
    expect(await find({ ...query, releaseMbid: null })).toEqual({
      status: 'found',
      title: 'River',
    });
  });

  it('reads every page of a release group', async () => {
    const { find } = setup([
      release('x', 'rus', RU),
      release('y', 'rus', RU),
      source,
      release('en', 'eng', EN),
    ]);
    expect(await find(query)).toEqual({ status: 'found', title: 'River' });
  });

  it('caches nothing when the group cannot be read in full', async () => {
    const { find, store } = setup([source], { total: 500 });
    expect(await find(query)).toEqual({ status: 'failed' });
    expect(store.get('river-key', 0)).toBeNull();
  });
});

describe('English album title', () => {
  const titled = (value: ReturnType<typeof release>, title: string) => ({
    ...value,
    title,
  });

  it('takes the release title of a matching translation', async () => {
    const { find, store } = setup([
      titled(source, 'Бумажный город'),
      titled(release('en', 'eng', EN), 'Paper City'),
    ]);
    expect(await find.album(query, 'album:1')).toBe('Paper City');
    expect(store.titles().get('album:1')).toBe('Paper City');
  });

  it('gives none for a different tracklist, and remembers that', async () => {
    const { find, requests } = setup([
      titled(source, 'Бумажный город'),
      titled(release('en', 'eng', ['x'], [1000]), 'Wrong'),
    ]);
    expect(await find.album(query, 'album:1')).toBeNull();
    const sent = requests.length;
    await find.album(query, 'album:1');
    expect(requests).toHaveLength(sent);
  });

  it('fetches the group once for the title and the album', async () => {
    const { find, requests } = setup([source, release('en', 'eng', EN)]);
    await Promise.all([find(query), find.album(query, 'album:1')]);
    expect(requests).toHaveLength(2);
  });

  it('sends nothing before consent', async () => {
    const { find, requests } = setup([source], { consent: false });
    expect(await find.album(query, 'album:1')).toBeNull();
    expect(requests).toEqual([]);
  });
});

describe('artist name', () => {
  const find = (aliases: object[], status = 200) =>
    createArtistNameFinder({
      fetch: async () => new Response(JSON.stringify({ aliases }), { status }),
      userAgent: 'test',
      queue: async () => {},
      sleep: async () => {},
    });
  const alias = (name: string, locale: string, primary = false) => ({
    name,
    locale,
    primary,
    type: 'Artist name',
  });

  it('takes the primary alias of the target language', async () => {
    const names = [alias('Primer band', 'en'), alias('Primer', 'en', true)];
    expect(await find(names)('a', 'en')).toBe('Primer');
  });

  it('gives none without an alias in that language', async () => {
    expect(await find([alias('Пример', 'ru', true)])('a', 'en')).toBeNull();
    expect(await find([], 404)('a', 'en')).toBeNull();
  });

  it('asks again when busy', async () => {
    let calls = 0;
    const lookUp = createArtistNameFinder({
      fetch: async () => {
        calls += 1;
        if (calls < 4) return new Response('', { status: 503 });
        return new Response(
          JSON.stringify({ aliases: [alias('Primer', 'en', true)] }),
        );
      },
      userAgent: 'test',
      queue: async () => {},
      sleep: async () => {},
    });
    expect(await lookUp('a', 'en')).toBe('Primer');
    expect(calls).toBe(4);
  });

  it('throws when busy, so nothing is remembered', async () => {
    await expect(find([], 503)('a', 'en')).rejects.toThrow();
  });
});

describe('script detection', () => {
  it('accepts only Latin letters', () => {
    expect(isLatinTitle('It’s a Test, Isn’t It!')).toBe(true);
    expect(isLatinTitle('Déjà Vu')).toBe(true);
    expect(isLatinTitle('Река')).toBe(false);
    expect(isLatinTitle('Река (River)')).toBe(false);
    expect(isLatinTitle('1984')).toBe(false);
  });

  it('names the script of a non-Latin title', () => {
    expect(scriptName('Река')).toBe('Cyrillic');
    expect(scriptName('東京')).toBe('Chinese');
    expect(scriptName('よる')).toBe('Japanese');
    expect(scriptName('River')).toBeNull();
    expect(scriptName('1984')).toBeNull();
  });
});
