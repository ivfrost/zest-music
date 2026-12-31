import { createRequire } from 'node:module';
import {
  LISTENBRAINZ_SCHEMA,
  type SqlDatabase,
  createListenBrainzStore,
} from '@/lib/listenbrainz/store';
import { describe, expect, it } from 'vitest';
import {
  type Backup,
  parseBackup,
  planFavoriteRestore,
  readListening,
  restoreListening,
} from './backup';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE play_log (
      id TEXT PRIMARY KEY, song_id TEXT, identity_key TEXT, title TEXT,
      artist_name TEXT, release_name TEXT, recording_mbid TEXT,
      release_mbid TEXT, artist_mbids TEXT, duration_seconds INTEGER,
      started_at INTEGER, ended_at INTEGER, listened_seconds REAL,
      status TEXT, completed_at INTEGER
    );
    CREATE TABLE song_stats (
      identity_key TEXT PRIMARY KEY, song_id TEXT, play_count INTEGER,
      skip_count INTEGER, last_played_at INTEGER, updated_at INTEGER
    );
    ${LISTENBRAINZ_SCHEMA}
  `);
  const db: SqlDatabase = {
    runSync: (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllSync: (sql, ...params) => sqlite.prepare(sql).all(...params),
    getFirstSync: (sql, ...params) =>
      sqlite.prepare(sql).get(...params) ?? null,
  };
  return db;
}

const play: Backup['plays'][number] = {
  id: 'p1',
  identity_key: 'k',
  title: 'Song',
  artist_name: 'Band',
  release_name: null,
  recording_mbid: null,
  release_mbid: null,
  artist_mbids: null,
  duration_seconds: 200,
  started_at: 1000,
  ended_at: 2000,
  listened_seconds: 200,
  status: 'completed',
  completed_at: 1500,
};
const data = {
  plays: [play],
  stats: [
    { identity_key: 'k', play_count: 5, skip_count: 1, last_played_at: 1000 },
  ],
};

describe('restoring listening data', () => {
  it('does not count twice', () => {
    const db = setup();
    expect(restoreListening(db, data)).toBe(1);
    expect(restoreListening(db, data)).toBe(0);
    expect(readListening(db)).toEqual(data);
  });

  it('keeps the larger count and the later date', () => {
    const db = setup();
    db.runSync("INSERT INTO song_stats VALUES ('k', NULL, 2, 4, 9000, 0)");
    restoreListening(db, data);
    expect(readListening(db).stats[0]).toEqual({
      identity_key: 'k',
      play_count: 5,
      skip_count: 4,
      last_played_at: 9000,
    });
  });

  it('is never uploaded, not even by a sync of the history', () => {
    const db = setup();
    const store = createListenBrainzStore(db);
    restoreListening(db, data);
    expect(store.countHistory()).toBe(0);
    store.queueHistory();
    store.queueListen('p1');
    expect(store.countPendingListens()).toBe(0);
  });
});

describe('the backup file', () => {
  const backup: Backup = {
    app: 'zest-music',
    version: 1,
    exportedAt: 1,
    favorites: [],
    ...data,
  };

  it('reads its own format and nothing else', () => {
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
    expect(parseBackup('{"app":"other"}')).toBeNull();
    expect(parseBackup('not json')).toBeNull();
  });

  it('adds only the favorites that are missing', () => {
    const favorite = (title: string, identityKey: string | null = null) => ({
      identityKey,
      title,
      artists: ['Band'],
      recordingMbid: null,
      addedAt: 5,
    });
    const library = ['One', 'Two'].map(title => ({
      songId: title,
      identityKey: `id-${title}`,
      title,
      artists: ['Band'],
      recordingMbid: null,
    }));
    const plan = planFavoriteRestore(
      [favorite('One'), favorite('Renamed', 'id-Two'), favorite('Gone')],
      library,
      new Set(['One']),
    );
    expect(plan.add).toEqual([{ songId: 'Two', addedAt: 5 }]);
    expect(plan.unmatched).toEqual(['Band – Gone']);
  });
});
