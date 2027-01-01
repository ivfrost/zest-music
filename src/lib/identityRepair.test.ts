import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  moveListeningKey,
  repairLibraryKeys,
  repairListeningStats,
} from './identityRepair';
import type { SqlDatabase } from './listenbrainz/store';
import { trackBaseKey } from './trackIdentity';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

function open(schema: string) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  const db: SqlDatabase = {
    runSync: (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllSync: (sql, ...params) => sqlite.prepare(sql).all(...params),
    getFirstSync: (sql, ...params) =>
      sqlite.prepare(sql).get(...params) ?? null,
  };
  return db;
}

const key = (title: string) =>
  trackBaseKey({
    artists: ['Artist'],
    title,
    album: 'Álbum',
    trackNumber: 1,
    discNumber: 1,
  });

describe('identity keys', () => {
  it('can be read back by the phone', () => {
    expect(key('One')).not.toContain('\u0000');
  });

  it('are repaired, and shared counts are split per song', () => {
    const library = open('CREATE TABLE songs (id TEXT, identity_key TEXT)');
    for (const title of ['One', 'Two']) {
      library.runSync(
        'INSERT INTO songs VALUES (?, ?)',
        title,
        key(title).replaceAll('\u001f', '\u0000'),
      );
    }
    const listening = open(`
      CREATE TABLE play_log (id TEXT, song_id TEXT, identity_key TEXT,
        status TEXT, started_at INTEGER);
      CREATE TABLE song_stats (identity_key TEXT PRIMARY KEY, song_id TEXT,
        play_count INTEGER, skip_count INTEGER, last_played_at INTEGER,
        updated_at INTEGER);
      INSERT INTO play_log VALUES ('a', 'One', 'artist', 'completed', 1),
        ('b', 'One', 'artist', 'completed', 2),
        ('c', 'Two', 'artist', 'skipped', 3);
    `);

    repairLibraryKeys(library);
    repairListeningStats(library, listening, 9);
    repairListeningStats(library, listening, 10);

    expect(
      listening.getAllSync(
        `SELECT identity_key, play_count, skip_count, updated_at
         FROM song_stats ORDER BY song_id`,
      ),
    ).toEqual([
      {
        identity_key: key('One'),
        play_count: 2,
        skip_count: 0,
        updated_at: 9,
      },
      {
        identity_key: key('Two'),
        play_count: 0,
        skip_count: 1,
        updated_at: 9,
      },
    ]);
  });
});

describe('moveListeningKey', () => {
  const listening = () => {
    const db = open(`
      CREATE TABLE song_stats (identity_key TEXT PRIMARY KEY, song_id TEXT,
        play_count INTEGER NOT NULL, skip_count INTEGER NOT NULL,
        last_played_at INTEGER, updated_at INTEGER NOT NULL);
      CREATE TABLE play_log (id TEXT PRIMARY KEY, identity_key TEXT NOT NULL);
    `);
    return db;
  };
  const stats = (db: SqlDatabase) =>
    db.getAllSync(
      'SELECT identity_key AS k, play_count AS p, skip_count AS s, last_played_at AS t FROM song_stats',
    );
  const add = (db: SqlDatabase, k: string, p: number, t: number | null) =>
    db.runSync(
      'INSERT INTO song_stats VALUES (?, ?, ?, 1, ?, 0)',
      k,
      'id',
      p,
      t,
    );

  it('renames stats and the log, and can run twice', () => {
    const db = listening();
    add(db, 'old', 3, 50);
    db.runSync("INSERT INTO play_log VALUES ('1', 'old')");
    moveListeningKey(db, 'old', 'new', 100);
    moveListeningKey(db, 'old', 'new', 100);
    expect(stats(db)).toEqual([{ k: 'new', p: 3, s: 1, t: 50 }]);
    expect(db.getAllSync('SELECT identity_key AS k FROM play_log')).toEqual([
      { k: 'new' },
    ]);
  });

  it('merges into a key that already has plays', () => {
    const db = listening();
    add(db, 'old', 3, null);
    add(db, 'new', 2, 80);
    moveListeningKey(db, 'old', 'new', 100);
    expect(stats(db)).toEqual([{ k: 'new', p: 5, s: 2, t: 80 }]);
  });
});
