import {
  type LyricsDatabase,
  countDownloads,
  countLyrics,
  deleteDownloads,
  deleteLyrics,
  ensureLyricsSchema,
  getLyrics,
  getSignatures,
  pendingDownloads,
  pruneLyrics,
  saveDownload,
  saveLyrics,
  searchLyrics,
  subscribeLyrics,
} from '@/lib/lyrics/store';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

async function database({ fts = true } = {}): Promise<LyricsDatabase> {
  const sqlite = new DatabaseSync(':memory:');
  const db: LyricsDatabase = {
    execAsync: async sql => {
      if (!fts && sql.includes('fts5')) throw new Error('no such module: fts5');
      sqlite.exec(sql);
    },
    withTransactionAsync: async task => {
      sqlite.exec('BEGIN');
      await task();
      sqlite.exec('COMMIT');
    },
    runAsync: async (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllAsync: async <T>(
      sql: string,
      ...params: (string | number | null)[]
    ) => sqlite.prepare(sql).all(...params) as T[],
    getFirstAsync: async <T>(
      sql: string,
      ...params: (string | number | null)[]
    ) => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
  };
  await ensureLyricsSchema(db);
  return db;
}

const found = (raw: string) => ({ raw, source: 'embedded' as const });

describe('lyrics store', () => {
  it('reads back parsed lyrics, replaced on a second save', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('old'));
    await saveLyrics(db, 'a', '2', found('[00:01.00]new'));
    expect(await getLyrics(db, 'a')).toEqual({
      synced: true,
      lines: [{ timeSeconds: 1, text: 'new' }],
    });
  });

  it('has nothing for unknown, lyric-less or deleted songs', async () => {
    const db = await database();
    expect(await getLyrics(db, 'a')).toBeNull();
    await saveLyrics(db, 'a', '1', found('text'));
    await saveLyrics(db, 'a', '2', null);
    expect(await getLyrics(db, 'a')).toBeNull();
    await saveLyrics(db, 'b', '1', found('text'));
    await deleteLyrics(db, ['b']);
    expect(await getLyrics(db, 'b')).toBeNull();
  });

  it('drops songs that left the library', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('text'));
    await saveLyrics(db, 'b', '1', found('text'));
    await pruneLyrics(db, new Set(['b']));
    expect(await getLyrics(db, 'a')).toBeNull();
    expect(await getLyrics(db, 'b')).not.toBeNull();
  });

  it('tells listeners which songs changed', async () => {
    const db = await database();
    const seen: string[] = [];
    const unsubscribe = subscribeLyrics(uris => seen.push(...uris));
    await saveLyrics(db, 'a', '1', null);
    await deleteLyrics(db, ['a', 'b']);
    unsubscribe();
    await saveLyrics(db, 'c', '1', null);
    expect(seen).toEqual(['a', 'a', 'b']);
  });
});

describe('lyrics search', () => {
  it('ignores case, accents and punctuation, and gives the line', async () => {
    const db = await database();
    await saveLyrics(
      db,
      'a',
      '1',
      found('[00:01.00]intro\n[00:05.00]Café—señor!'),
    );
    expect(await searchLyrics(db, 'cafe senor')).toEqual([
      { uri: 'a', line: 'Café—señor!', timeSeconds: 5 },
    ]);
  });

  it('finds a phrase across two lines, with the last word unfinished', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('Hello darkness\nmy old friend'));
    expect(await searchLyrics(db, 'darkness my ol')).toEqual([
      { uri: 'a', line: 'Hello darkness', timeSeconds: null },
    ]);
  });

  it('asks for three characters and survives query syntax', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('cat'));
    expect(await searchLyrics(db, 'ca')).toEqual([]);
    expect(await searchLyrics(db, '')).toEqual([]);
    expect(await searchLyrics(db, '"*() OR')).toEqual([]);
    expect(await searchLyrics(db, '"cat*')).toHaveLength(1);
  });

  it('follows replaced, emptied and deleted lyrics', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('first words'));
    await saveLyrics(db, 'a', '2', found('other words'));
    expect(await searchLyrics(db, 'first')).toEqual([]);
    expect(await searchLyrics(db, 'words')).toHaveLength(1);
    await saveLyrics(db, 'a', '3', null);
    expect(await searchLyrics(db, 'words')).toEqual([]);
    await saveLyrics(db, 'b', '1', found('words'));
    await deleteLyrics(db, ['b']);
    expect(await searchLyrics(db, 'words')).toEqual([]);
  });

  it('keeps writes that overlap apart', async () => {
    const db = await database();
    await Promise.all([
      saveLyrics(db, 'a', '1', found('words')),
      deleteLyrics(db, ['z']),
      saveLyrics(db, 'b', '1', found('words')),
    ]);
    expect(await searchLyrics(db, 'words')).toHaveLength(2);
  });

  it('re-reads songs that were stored before the index existed', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('words'));
    await db.execAsync('DROP TABLE lyrics_fts');
    await ensureLyricsSchema(db);
    expect(await getSignatures(db)).toEqual(new Map());
  });

  it('still stores lyrics without FTS5', async () => {
    const db = await database({ fts: false });
    await saveLyrics(db, 'a', '1', found('words'));
    expect(await getLyrics(db, 'a')).not.toBeNull();
    expect(await searchLyrics(db, 'words')).toEqual([]);
  });

  it('counts what is stored', async () => {
    const db = await database();
    await saveLyrics(db, 'a', '1', found('[00:01.00]x'));
    await saveLyrics(db, 'b', '1', { raw: '夜に駆ける', source: 'sidecar' });
    await saveLyrics(db, 'c', '1', null);
    expect(await countLyrics(db)).toEqual({
      scanned: 3,
      synced: 1,
      plain: 1,
      none: 1,
      sidecar: 1,
      embedded: 1,
      cjk: 1,
    });
  });
});

describe('downloaded lyrics', () => {
  const song = (uri: string, title = 'Title') => ({
    uri,
    title,
    artist: 'Artist',
    album: null,
    durationSeconds: 100,
  });
  const DAY = 24 * 60 * 60 * 1000;
  const synced = '[00:02.00]downloaded words';

  async function withSong(raw: string | null) {
    const db = await database();
    await saveLyrics(db, 'a', '1', raw === null ? null : found(raw));
    return db;
  }

  it('beats plain file lyrics only when synced', async () => {
    const db = await withSong('file words');
    await saveDownload(db, song('a'), 'plain', 'downloaded words', 0);
    expect((await getLyrics(db, 'a'))?.lines[0].text).toBe('file words');
    await saveDownload(db, song('a'), 'synced', synced, 0);
    expect((await getLyrics(db, 'a'))?.synced).toBe(true);
    expect(await searchLyrics(db, 'file words')).toEqual([]);
    expect(await searchLyrics(db, 'downloaded')).toHaveLength(1);
  });

  it('keeps synced file lyrics, and fills an empty song', async () => {
    const db = await withSong('[00:01.00]file words');
    await saveDownload(db, song('a'), 'synced', synced, 0);
    expect((await getLyrics(db, 'a'))?.lines[0].text).toBe('file words');
    await saveLyrics(db, 'b', '1', null);
    await saveDownload(db, song('b'), 'plain', 'downloaded words', 0);
    expect((await getLyrics(db, 'b'))?.synced).toBe(false);
  });

  it('counts downloaded lyrics, not the other answers', async () => {
    const db = await withSong(null);
    await saveDownload(db, song('a'), 'missing', null, 0);
    expect(await countDownloads(db)).toBe(0);
    await saveDownload(db, song('a'), 'synced', synced, 0);
    expect(await countDownloads(db)).toBe(1);
    await deleteDownloads(db);
    expect(await countDownloads(db)).toBe(0);
  });

  it('gives the file lyrics back when downloads are deleted', async () => {
    const db = await withSong('file words');
    await saveDownload(db, song('a'), 'synced', synced, 0);
    await deleteDownloads(db);
    expect((await getLyrics(db, 'a'))?.lines[0].text).toBe('file words');
    expect(await searchLyrics(db, 'file words')).toHaveLength(1);
    expect(await searchLyrics(db, 'downloaded')).toEqual([]);
  });

  it('asks only for songs without synced lyrics or an answer', async () => {
    const db = await withSong('file words');
    await saveLyrics(db, 'b', '1', found('[00:01.00]timed'));
    const all = [song('a'), song('b'), song('unscanned')];
    expect(await pendingDownloads(db, all, 0)).toEqual([song('a')]);
    await saveDownload(db, song('a'), 'instrumental', null, 0);
    expect(await pendingDownloads(db, all, 100 * DAY)).toEqual([]);
    await saveDownload(db, song('a'), 'missing', null, 0);
    expect(await pendingDownloads(db, all, 29 * DAY)).toEqual([]);
    expect(await pendingDownloads(db, all, 30 * DAY)).toEqual([song('a')]);
  });

  it('asks again, and hides the old text, when the tags change', async () => {
    const db = await withSong('file words');
    await saveDownload(db, song('a'), 'synced', synced, 0);
    const renamed = song('a', 'Other');
    expect(await pendingDownloads(db, [renamed], 0)).toEqual([renamed]);
    expect((await getLyrics(db, 'a'))?.lines[0].text).toBe('file words');
  });

  it('keeps downloads when the file is read again', async () => {
    const db = await withSong('file words');
    await saveDownload(db, song('a'), 'synced', synced, 0);
    await saveLyrics(db, 'a', '2', found('file words'));
    expect(await searchLyrics(db, 'downloaded')).toHaveLength(1);
  });

  it('stores nothing for a removed song', async () => {
    const db = await withSong('file words');
    await saveDownload(db, song('a'), 'synced', synced, 0);
    await deleteLyrics(db, ['a']);
    await saveDownload(db, song('a'), 'synced', synced, 0);
    await saveLyrics(db, 'a', '1', null);
    expect(await getLyrics(db, 'a')).toBeNull();
  });

  it('drops the old text when the song can no longer be asked about', async () => {
    const db = await withSong(null);
    await saveDownload(db, song('a'), 'synced', synced, 0);
    const untagged = { ...song('a'), artist: 'Unknown Artist' };
    expect(await pendingDownloads(db, [untagged], 0)).toEqual([]);
    expect(await getLyrics(db, 'a')).toBeNull();
  });
});
