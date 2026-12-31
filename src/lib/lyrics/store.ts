import { TRANSLATION_SCHEMA } from '@/lib/translation/translate';
import {
  type DownloadKind,
  type TrackQuery,
  isSendable,
  queryKey,
} from './lrclib';
import { findMatchingLine, foldLyric } from './match';
import { type ParsedLyrics, parseLyrics } from './parse';
import type { FoundLyrics } from './pick';

/** The part of expo-sqlite's database that the store uses. */
export type LyricsDatabase = {
  execAsync(sql: string): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  runAsync(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<unknown>;
  getAllAsync<T>(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<T[]>;
  getFirstAsync<T>(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<T | null>;
};

type Listener = (uris: readonly string[]) => void;
const listeners = new Set<Listener>();

/** Called with the songs whose lyrics were saved or deleted. */
export function subscribeLyrics(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(uris: readonly string[]) {
  for (const listener of listeners) listener(uris);
}

/**
 * File lyrics and downloaded ones live apart. Shown, in this order: synced from
 * the file, synced download, plain from the file, plain download.
 */
function effective(
  file: string | null,
  downloaded: string | null,
): ParsedLyrics | null {
  const own = file ? parseLyrics(file) : null;
  const other = downloaded ? parseLyrics(downloaded) : null;
  if (own?.synced) return own;
  if (other?.synced) return other;
  return own ?? other;
}

const WITH_DOWNLOADS =
  'lyrics LEFT JOIN downloads ON downloads.uri = lyrics.uri';

/** Databases whose full-text index exists. */
const searchable = new WeakSet<LyricsDatabase>();

/**
 * One write at a time: two transactions cannot overlap on a connection, and
 * indexing and pruning both write.
 */
let lastWrite: Promise<unknown> = Promise.resolve();
function write(db: LyricsDatabase, task: () => Promise<void>): Promise<void> {
  const next = lastWrite.then(() => db.withTransactionAsync(task));
  lastWrite = next.catch(() => {});
  return next;
}

export async function ensureLyricsSchema(db: LyricsDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS lyrics (
      uri TEXT PRIMARY KEY NOT NULL,
      signature TEXT NOT NULL,
      raw TEXT,
      source TEXT
    );
    CREATE TABLE IF NOT EXISTS downloads (
      uri TEXT PRIMARY KEY NOT NULL,
      query TEXT NOT NULL,
      kind TEXT NOT NULL,
      raw TEXT,
      fetched_at INTEGER NOT NULL
    );
    ${TRANSLATION_SCHEMA}
  `);
  try {
    const existing = await db.getFirstAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE name = 'lyrics_fts'",
    );
    if (!existing) {
      // Songs stored without an index are read again, so they get one.
      await db.execAsync(`
        CREATE VIRTUAL TABLE lyrics_fts USING fts5(body);
        DELETE FROM lyrics;
      `);
    }
    searchable.add(db);
  } catch (error) {
    console.warn('[Lyrics] Search is unavailable:', error);
  }
}

/** Index rows share the rowid of their song. Call before the row changes. */
async function unindex(db: LyricsDatabase, uri: string): Promise<void> {
  if (!searchable.has(db)) return;
  await db.runAsync(
    'DELETE FROM lyrics_fts WHERE rowid = (SELECT rowid FROM lyrics WHERE uri = ?)',
    uri,
  );
}

/** Indexes the text the song now shows. Call inside a write, after unindex. */
async function index(db: LyricsDatabase, uri: string): Promise<void> {
  if (!searchable.has(db)) return;
  const row = await db.getFirstAsync<{
    file: string | null;
    downloaded: string | null;
  }>(
    `SELECT lyrics.raw AS file, downloads.raw AS downloaded
     FROM ${WITH_DOWNLOADS} WHERE lyrics.uri = ?`,
    uri,
  );
  const body = effective(row?.file ?? null, row?.downloaded ?? null)
    ?.lines.map(line => foldLyric(line.text))
    .filter(Boolean)
    .join(' ');
  if (!body) return;
  await db.runAsync(
    `INSERT INTO lyrics_fts (rowid, body)
     SELECT rowid, ? FROM lyrics WHERE uri = ?`,
    body,
    uri,
  );
}

/** A null result is kept too, so a song without lyrics is not read again. */
export async function saveLyrics(
  db: LyricsDatabase,
  uri: string,
  signature: string,
  result: FoundLyrics | null,
): Promise<void> {
  await write(db, async () => {
    await unindex(db, uri);
    await db.runAsync(
      `INSERT OR REPLACE INTO lyrics (uri, signature, raw, source)
       VALUES (?, ?, ?, ?)`,
      uri,
      signature,
      result?.raw ?? null,
      result?.source ?? null,
    );
    await index(db, uri);
  });
  notify([uri]);
}

export async function deleteLyrics(
  db: LyricsDatabase,
  uris: readonly string[],
): Promise<void> {
  if (uris.length === 0) return;
  await write(db, async () => {
    for (const uri of uris) {
      await unindex(db, uri);
      await db.runAsync('DELETE FROM lyrics WHERE uri = ?', uri);
      await db.runAsync('DELETE FROM downloads WHERE uri = ?', uri);
    }
  });
  notify(uris);
}

/** Signature of each stored song, to skip files that have not changed. */
export async function getSignatures(
  db: LyricsDatabase,
): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ uri: string; signature: string }>(
    'SELECT uri, signature FROM lyrics',
  );
  return new Map(rows.map(row => [row.uri, row.signature]));
}

/** Removes every stored song that is no longer in the library. */
export async function pruneLyrics(
  db: LyricsDatabase,
  liveUris: ReadonlySet<string>,
): Promise<void> {
  const stored = await getSignatures(db);
  await deleteLyrics(
    db,
    [...stored.keys()].filter(uri => !liveUris.has(uri)),
  );
}

export async function getLyrics(
  db: LyricsDatabase,
  uri: string,
): Promise<ParsedLyrics | null> {
  const row = await db.getFirstAsync<{
    file: string | null;
    downloaded: string | null;
  }>(
    `SELECT lyrics.raw AS file, downloads.raw AS downloaded
     FROM ${WITH_DOWNLOADS} WHERE lyrics.uri = ?`,
    uri,
  );
  return effective(row?.file ?? null, row?.downloaded ?? null);
}

export type LyricMatch = {
  uri: string;
  line: string;
  timeSeconds: number | null;
};

/** Shorter queries match too much to be useful. */
const MIN_QUERY_LENGTH = 3;

/** Songs whose lyrics hold the query as a phrase, best matches first. */
export async function searchLyrics(
  db: LyricsDatabase,
  query: string,
  limit = 100,
): Promise<LyricMatch[]> {
  const folded = foldLyric(query);
  if (folded.length < MIN_QUERY_LENGTH || !searchable.has(db)) return [];
  // Folding leaves only letters, digits and spaces: no query syntax survives.
  const rows = await db.getAllAsync<{
    uri: string;
    file: string | null;
    downloaded: string | null;
  }>(
    `SELECT lyrics.uri AS uri, lyrics.raw AS file, downloads.raw AS downloaded
     FROM lyrics_fts JOIN lyrics ON lyrics.rowid = lyrics_fts.rowid
     LEFT JOIN downloads ON downloads.uri = lyrics.uri
     WHERE lyrics_fts MATCH ? ORDER BY lyrics_fts.rank LIMIT ?`,
    `"${folded}"*`,
    limit,
  );
  return rows.flatMap(({ uri, file, downloaded }) => {
    const lines = effective(file, downloaded)?.lines ?? [];
    const index = findMatchingLine(lines, folded);
    if (index === null) return [];
    const { text, timeSeconds } = lines[index];
    return [{ uri, line: text, timeSeconds }];
  });
}

/** Han, kana and Hangul, which the index can only match from the start. */
const CJK =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Totals only, never lyric text. */
export async function countLyrics(db: LyricsDatabase) {
  const rows = await db.getAllAsync<{
    raw: string | null;
    source: string | null;
  }>('SELECT raw, source FROM lyrics');
  const counts = {
    scanned: rows.length,
    synced: 0,
    plain: 0,
    none: 0,
    sidecar: 0,
    embedded: 0,
    cjk: 0,
  };
  for (const { raw, source } of rows) {
    const parsed = raw ? parseLyrics(raw) : null;
    if (!parsed) {
      counts.none += 1;
      continue;
    }
    counts[parsed.synced ? 'synced' : 'plain'] += 1;
    counts[source === 'sidecar' ? 'sidecar' : 'embedded'] += 1;
    if (CJK.test(raw ?? '')) counts.cjk += 1;
  }
  return counts;
}

/** Stores an answer of LRCLIB. A song no longer indexed is left alone. */
export async function saveDownload(
  db: LyricsDatabase,
  query: TrackQuery,
  kind: DownloadKind,
  raw: string | null,
  fetchedAt: number,
): Promise<void> {
  const { uri } = query;
  await write(db, async () => {
    const song = await db.getFirstAsync<{ uri: string }>(
      'SELECT uri FROM lyrics WHERE uri = ?',
      uri,
    );
    if (!song) return;
    await unindex(db, uri);
    await db.runAsync(
      `INSERT OR REPLACE INTO downloads (uri, query, kind, raw, fetched_at)
       VALUES (?, ?, ?, ?, ?)`,
      uri,
      queryKey(query),
      kind,
      raw,
      fetchedAt,
    );
    await index(db, uri);
  });
  notify([uri]);
}

const MISSING_RETRY_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Songs still to ask about. Answers for changed tags are dropped first, so
 * their text stops showing.
 */
export async function pendingDownloads(
  db: LyricsDatabase,
  queries: readonly TrackQuery[],
  now: number,
): Promise<TrackQuery[]> {
  const rows = await db.getAllAsync<{
    uri: string;
    file: string | null;
    query: string | null;
    kind: DownloadKind | null;
    fetched_at: number | null;
  }>(
    `SELECT lyrics.uri AS uri, lyrics.raw AS file, downloads.query AS query,
       downloads.kind AS kind, downloads.fetched_at AS fetched_at
     FROM ${WITH_DOWNLOADS}`,
  );
  const stored = new Map(rows.map(row => [row.uri, row]));
  const pending: TrackQuery[] = [];
  const stale: string[] = [];
  for (const query of queries) {
    const row = stored.get(query.uri);
    if (!row) continue;
    if (row.query !== null && row.query !== queryKey(query)) {
      stale.push(query.uri);
    } else if (
      row.kind !== null &&
      (row.kind !== 'missing' || now - (row.fetched_at ?? 0) < MISSING_RETRY_MS)
    ) {
      continue;
    }
    if (isSendable(query) && !(row.file && parseLyrics(row.file)?.synced)) {
      pending.push(query);
    }
  }
  await removeDownloads(db, stale);
  return pending;
}

async function removeDownloads(
  db: LyricsDatabase,
  uris: readonly string[],
): Promise<void> {
  if (uris.length === 0) return;
  await write(db, async () => {
    for (const uri of uris) {
      await unindex(db, uri);
      await db.runAsync('DELETE FROM downloads WHERE uri = ?', uri);
      await index(db, uri);
    }
  });
  notify(uris);
}

/** Forgets every download. The file lyrics show again. */
export async function deleteDownloads(db: LyricsDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ uri: string }>(
    'SELECT uri FROM downloads',
  );
  await removeDownloads(
    db,
    rows.map(row => row.uri),
  );
}

/** Songs with downloaded text. "Not found" and instrumental do not count. */
export async function countDownloads(db: LyricsDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(raw) AS total FROM downloads',
  );
  return row?.total ?? 0;
}
