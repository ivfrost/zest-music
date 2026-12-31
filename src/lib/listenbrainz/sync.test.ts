import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildListen, favoriteKey } from './payload';
import {
  LISTENBRAINZ_SCHEMA,
  type SqlDatabase,
  createListenBrainzStore,
} from './store';
import { createListenBrainzSync } from './sync';

// biome-ignore lint/suspicious/noExplicitAny: request bodies vary per endpoint.
type Body = any;

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const track = {
  artist: 'Artist',
  title: 'Song',
  release: 'Album',
  recordingMbid: null as string | null,
};

type Reply = { status: number; body?: unknown } | 'offline' | 'hang';

function setup(
  reply: (url: string, body: Body) => Reply = () => ({ status: 200 }),
) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE play_log (
      id TEXT PRIMARY KEY, title TEXT, artist_name TEXT, release_name TEXT,
      recording_mbid TEXT, release_mbid TEXT, artist_mbids TEXT,
      duration_seconds INTEGER, started_at INTEGER, completed_at INTEGER
    );
    ${LISTENBRAINZ_SCHEMA}
  `);
  const db: SqlDatabase = {
    runSync: (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllSync: (sql, ...params) => sqlite.prepare(sql).all(...params),
    getFirstSync: (sql, ...params) =>
      sqlite.prepare(sql).get(...params) ?? null,
  };
  const requests: { url: string; body: Body }[] = [];
  const retries: number[] = [];
  let token: string | null = null;
  let clock = 0;
  const store = createListenBrainzStore(db);
  const sync = createListenBrainzSync({
    store,
    tokens: {
      get: async () => token,
      set: async value => {
        token = value;
      },
      delete: async () => {
        token = null;
      },
    },
    fetch: async (url, init) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ url, body });
      const result = url.endsWith('/validate-token')
        ? { status: 200, body: { valid: true, user_name: 'me' } }
        : reply(url, body);
      if (result === 'offline') throw new TypeError('Network request failed');
      if (result === 'hang') {
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error()));
        });
      }
      const json = JSON.stringify(result.body ?? {});
      return new Response(result.status === 204 ? null : json, {
        status: result.status,
      });
    },
    userAgent: 'test',
    clientVersion: '1.0.0',
    now: () => clock + 100_000_000,
    sleep: async ms => {
      clock += ms;
    },
    schedule: (_task, ms) => {
      retries.push(ms);
      return () => {};
    },
  });
  const play = (id: string, completed = true, title = 'Song') =>
    sqlite
      .prepare('INSERT INTO play_log VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(
        id,
        title,
        'Artist',
        'Album',
        null,
        null,
        null,
        200,
        5000,
        completed ? 9000 : null,
      );
  const connect = async () => {
    await sync.connect('secret');
    await sync.flush();
    requests.length = 0;
  };
  const advance = (ms: number) => {
    clock += ms;
  };
  return {
    advance,
    store,
    sync,
    requests,
    retries,
    play,
    connect,
    token: () => token,
  };
}

describe('nothing is sent without consent', () => {
  it('makes no request while never connected', async () => {
    const t = setup();
    t.play('a');
    t.sync.onListenCompleted('a');
    t.sync.onFavoriteChange([track], 1);
    void t.sync.syncNow([]);
    t.sync.setPaused(false);
    await t.sync.flush();
    expect(t.requests).toEqual([]);
  });

  it('makes no request while paused, and sends after resume', async () => {
    const t = setup();
    await t.connect();
    t.sync.setPaused(true);
    t.play('a');
    t.sync.onListenCompleted('a');
    await t.sync.flush();
    expect(t.requests).toEqual([]);
    t.sync.setPaused(false);
    await t.sync.flush();
    expect(t.requests).toHaveLength(1);
  });

  it('deletes the token and queue on disconnect and stays quiet', async () => {
    const t = setup();
    await t.connect();
    t.sync.setPaused(true);
    t.play('a');
    t.sync.onListenCompleted('a');
    await t.sync.disconnect();
    await t.sync.flush();
    expect(t.token()).toBeNull();
    expect(t.requests).toEqual([]);
    expect(t.sync.getStatus().pendingListens).toBe(0);
  });

  it('does not upload history or favorites on connect', async () => {
    const t = setup();
    t.play('a');
    await t.sync.connect('secret');
    await t.sync.flush();
    expect(t.requests.map(r => r.url)).toEqual([
      'https://api.listenbrainz.org/1/validate-token',
    ]);
  });
});

describe('sync now', () => {
  it('sends nothing while never connected', async () => {
    const t = setup();
    t.play('a');
    await t.sync.syncNow([track]);
    expect(t.requests).toEqual([]);
  });

  it('sends unsent history and favorites together', async () => {
    const t = setup();
    t.play('a');
    await t.connect();
    await t.sync.syncNow([{ ...track, recordingMbid: 'mbid' }]);
    expect(t.requests.map(r => r.url.split('/1/')[1])).toEqual([
      'submit-listens',
      'feedback/recording-feedback',
    ]);
  });
});

describe('manual limits', () => {
  it('ignores a second sync within a minute', async () => {
    const t = setup();
    await t.connect();
    await t.sync.syncNow([]);
    expect(t.sync.syncWaitMs()).toBeGreaterThan(0);
    t.play('a');
    await t.sync.syncNow([]);
    expect(t.requests).toEqual([]);
    t.advance(61 * 1000);
    await t.sync.syncNow([]);
    expect(t.requests).toHaveLength(1);
  });

  it('refetches recommendations by hand only after ten minutes', async () => {
    const t = setup(() => ({ status: 204 }));
    await t.connect();
    await t.sync.refreshRecommendations(true);
    expect(await t.sync.refreshRecommendations(true)).toBe('skipped');
    t.advance(11 * 60 * 1000);
    expect(await t.sync.refreshRecommendations(true)).toBe('updated');
  });
});

describe('listens', () => {
  it('uploads only completed plays from history, once', async () => {
    const t = setup();
    t.play('a');
    t.play('b', false);
    await t.connect();
    void t.sync.syncNow([]);
    await t.sync.flush();
    void t.sync.syncNow([]);
    await t.sync.flush();
    expect(t.requests).toHaveLength(1);
    expect(t.requests[0].body.listen_type).toBe('single');
    expect(t.requests[0].body.payload[0].listened_at).toBe(5);
  });

  it('keeps the queue offline and schedules a retry', async () => {
    let online = false;
    const t = setup(() => (online ? { status: 200 } : 'offline'));
    await t.connect();
    t.play('a');
    t.sync.onListenCompleted('a');
    await t.sync.flush();
    expect(t.sync.getStatus().pendingListens).toBe(1);
    expect(t.retries[0]).toBe(30_000);
    online = true;
    await t.sync.flush();
    expect(t.sync.getStatus().pendingListens).toBe(0);
  });

  it('treats 401 as a sign-in problem, not a disconnect', async () => {
    const t = setup(() => ({ status: 401 }));
    await t.connect();
    t.play('a');
    t.sync.onListenCompleted('a');
    await t.sync.flush();
    await t.sync.flush();
    expect(t.requests).toHaveLength(1);
    expect(t.sync.getStatus()).toMatchObject({
      connected: true,
      authError: true,
      pendingListens: 1,
    });
  });

  it('splits a rejected batch and drops only the bad listen', async () => {
    const t = setup((_url, body) => ({
      status: body.payload.some(
        (l: Body) => l.track_metadata.track_name === 'Bad',
      )
        ? 400
        : 200,
    }));
    t.play('a');
    t.play('b', true, 'Bad');
    t.play('c');
    await t.connect();
    void t.sync.syncNow([]);
    await t.sync.flush();
    expect(t.sync.getStatus().pendingListens).toBe(0);
    // The rejected one is not reported as uploaded.
    expect(t.sync.sentItems().listens).toHaveLength(2);
  });

  it('wipes queued listens with the listening history', async () => {
    const t = setup();
    await t.connect();
    t.sync.setPaused(true);
    t.play('a');
    t.sync.onListenCompleted('a');
    t.sync.clearListens();
    expect(t.sync.getStatus().pendingListens).toBe(0);
  });

  it('sends only listed fields and no file path', () => {
    const listen = buildListen(
      {
        ...track,
        startedAtMs: 5000,
        durationSeconds: 200,
        releaseMbid: null,
        artistMbids: [],
      },
      '1.0.0',
    );
    expect(Object.keys(listen.track_metadata.additional_info).sort()).toEqual([
      'duration',
      'submission_client',
      'submission_client_version',
    ]);
    expect(JSON.stringify(listen)).not.toMatch(/file:|content:|\/storage\//);
  });
});

describe('stalled requests', () => {
  it('are dropped by the next sync, which then sends the queue', async () => {
    let hang = true;
    const t = setup(() => (hang ? 'hang' : { status: 200 }));
    await t.connect().catch(() => {});
    t.play('a');
    t.sync.onListenCompleted('a');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(t.sync.getStatus().sending).toBe(true);
    hang = false;
    t.advance(61_000);
    t.play('b');
    t.sync.onListenCompleted('b');
    await t.sync.flush();
    expect(t.sync.getStatus()).toMatchObject({
      pendingListens: 0,
      sending: false,
    });
  });

  it('record why a send failed, then clear it', async () => {
    let status = 403;
    const t = setup(() => ({ status }));
    await t.connect();
    t.play('a');
    t.sync.onListenCompleted('a');
    await t.sync.flush();
    expect(t.sync.getStatus().lastError).toBe(403);
    status = 200;
    await t.sync.flush();
    expect(t.sync.getStatus().lastError).toBeNull();
  });
});

describe('pause during a flush', () => {
  it('still sends the queue after an immediate resume', async () => {
    let interrupt = () => {};
    const t = setup(() => {
      interrupt();
      return { status: 200 };
    });
    await t.connect();
    interrupt = () => {
      interrupt = () => {};
      t.sync.setPaused(true);
      t.sync.setPaused(false);
    };
    t.play('a');
    t.sync.onListenCompleted('a');
    await t.sync.flush();
    expect(t.sync.getStatus().pendingListens).toBe(0);
  });
});

describe('favorites', () => {
  it('are marked sent, with keys the phone database can read back', async () => {
    const t = setup();
    await t.connect();
    t.sync.onFavoriteChange([{ ...track, recordingMbid: 'mbid' }], 1);
    await t.sync.flush();
    expect(t.sync.getStatus().pendingFavorites).toBe(0);
    expect(favoriteKey(track)).not.toContain('\u0000');
  });

  it('looks up an MBID, then sends score 1', async () => {
    const t = setup(url => ({
      status: 200,
      body: url.includes('/metadata/lookup/') ? { recording_mbid: 'mbid' } : {},
    }));
    await t.connect();
    t.sync.onFavoriteChange([track], 1);
    await t.sync.flush();
    // The consent text promises artist and title only.
    expect(new URL(t.requests[0].url).search).toBe(
      '?artist_name=Artist&recording_name=Song',
    );
    expect(t.requests.at(-1)?.body).toEqual({
      recording_mbid: 'mbid',
      score: 1,
    });
  });

  it('falls back to the MSID from listen history', async () => {
    const t = setup(url => ({
      status: 200,
      body: url.includes('/listens?')
        ? {
            payload: {
              listens: [
                {
                  recording_msid: 'msid',
                  track_metadata: { artist_name: 'artist', track_name: 'song' },
                },
              ],
            },
          }
        : {},
    }));
    await t.connect();
    t.sync.onFavoriteChange([track], 1);
    await t.sync.flush();
    expect(t.requests.at(-1)?.body).toEqual({
      recording_msid: 'msid',
      score: 1,
    });
  });

  it('keeps a toggle made while the previous one is in flight', async () => {
    let toggle = () => {};
    const t = setup(url => {
      if (url.includes('recording-feedback')) toggle();
      return { status: 200 };
    });
    await t.connect();
    const tagged = { ...track, recordingMbid: 'mbid' };
    toggle = () => {
      toggle = () => {};
      t.sync.onFavoriteChange([tagged], 0);
    };
    t.sync.onFavoriteChange([tagged], 1);
    await t.sync.flush();
    expect(t.requests.map(r => r.body.score)).toEqual([1, 0]);
  });

  it('offers to connect once, on the third favorite', () => {
    const t = setup();
    expect(t.sync.takeConnectOffer(2)).toBe(false);
    expect(t.sync.takeConnectOffer(3)).toBe(true);
    expect(t.sync.takeConnectOffer(4)).toBe(false);
  });
});

describe('recommendations', () => {
  const reply = (url: string) =>
    url.includes('/cf/')
      ? {
          status: 200,
          body: { payload: { mbids: [{ recording_mbid: 'm', score: 2 }] } },
        }
      : {
          status: 200,
          body: {
            m: {
              recording: { name: 'Title' },
              artist: {
                name: 'Who',
                artists: [{ name: 'Who', artist_mbid: 'a' }],
              },
              release: { name: 'R', mbid: 'r', year: 2001 },
            },
          },
        };

  it('are not requested while disconnected or paused', async () => {
    const t = setup(reply);
    await t.sync.refreshRecommendations(true);
    expect(t.requests).toEqual([]);
    await t.connect();
    t.sync.setPaused(true);
    await t.sync.refreshRecommendations(true);
    expect(t.requests).toEqual([]);
  });

  it('are cached with names and not refetched while fresh', async () => {
    const t = setup(reply);
    await t.connect();
    expect(await t.sync.refreshRecommendations(false)).toBe('updated');
    expect(await t.sync.refreshRecommendations(false)).toBe('skipped');
    expect(t.requests).toHaveLength(2);
    expect(t.requests[1].body).toEqual({
      recording_mbids: ['m'],
      inc: 'artist release',
    });
    expect(t.store.recommendations()).toMatchObject([
      { title: 'Title', artist: 'Who', releaseMbid: 'r', year: 2001 },
    ]);
  });

  it('treats 204 as none yet', async () => {
    const t = setup(() => ({ status: 204 }));
    await t.connect();
    expect(await t.sync.refreshRecommendations(true)).toBe('updated');
    expect(t.store.recommendations()).toEqual([]);
  });

  it('keeps the cached list when a later answer is empty', async () => {
    let down = false;
    const t = setup(url => (down ? { status: 204 } : reply(url)));
    await t.connect();
    await t.sync.refreshRecommendations(true);
    down = true;
    t.advance(11 * 60 * 1000);
    await t.sync.refreshRecommendations(true);
    expect(t.store.recommendations()).toHaveLength(1);
  });
});

describe('request code', () => {
  it('only api.ts can reach the network', () => {
    const folder = path.resolve(process.cwd(), 'src/lib/listenbrainz');
    for (const file of readdirSync(folder)) {
      if (file.endsWith('.test.ts') || file === 'api.ts') continue;
      if (file === 'service.ts') continue;
      const source = readFileSync(path.join(folder, file), 'utf8');
      expect(source, file).not.toMatch(/\bfetch\s*\(|https?:\/\//);
    }
  });
});

describe('reading favorites back', () => {
  const page = (offset: number, count: number, total: number) => ({
    status: 200,
    body: {
      total_count: total,
      feedback: Array.from({ length: count }, (_, i) => ({
        created: 1000 + offset + i,
        recording_mbid: `m${offset + i}`,
        track_metadata: { artist_name: 'Artist', track_name: `T${offset + i}` },
      })),
    },
  });
  const reply = (url: string): Reply => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    return page(offset, offset === 0 ? 100 : 20, 120);
  };

  it('reads nothing while disconnected or paused', async () => {
    const t = setup(reply);
    expect((await t.sync.fetchFavorites()).ok).toBe(false);
    await t.connect();
    t.sync.setPaused(true);
    expect((await t.sync.fetchFavorites()).ok).toBe(false);
    expect(t.requests).toEqual([]);
  });

  it('pages through them all and only reads', async () => {
    const t = setup(reply);
    await t.connect();
    const result = await t.sync.fetchFavorites();
    expect(result.ok && result.favorites).toHaveLength(120);
    expect(result.ok && result.favorites[0]).toMatchObject({
      recordingMbid: 'm0',
      title: 'T0',
      createdAt: 1_000_000,
    });
    expect(t.requests.every(r => r.url.includes('get-feedback'))).toBe(true);
    expect(t.requests.every(r => r.body === undefined)).toBe(true);
  });

  it('unfavorites an imported track under the ID it was imported with', async () => {
    const t = setup();
    await t.connect();
    t.sync.noteImported([
      { track, recordingMbid: 'theirs', recordingMsid: null },
    ]);
    expect(t.sync.favoritesToUpload([track])).toEqual([]);
    t.sync.onFavoriteChange([{ ...track, recordingMbid: 'mine' }], 0);
    expect(t.sync.isRemovalPending(track)).toBe(true);
    await t.sync.flush();
    expect(t.requests.at(-1)?.body).toEqual({
      recording_mbid: 'theirs',
      score: 0,
    });
    expect(t.sync.isRemovalPending(track)).toBe(false);
  });
});
