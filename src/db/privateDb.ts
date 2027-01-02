import { WAITING_FAVORITES_SCHEMA } from '@/lib/backup/backup';
import { DISCOVER_SCHEMA } from '@/lib/discover/store';
import { LISTENBRAINZ_SCHEMA } from '@/lib/listenbrainz/store';
import { NAME_MATCH_SCHEMA } from '@/lib/names/store';
import { ENGLISH_TITLE_SCHEMA } from '@/lib/titles/store';
import { randomUUID } from 'expo-crypto';
import { type SQLiteDatabase, openDatabaseSync } from 'expo-sqlite';
import { getPrivateDirectory } from '../../modules/private-storage';

const PRIVATE_DB_NAME = 'zestmusic-private';
const SCHEMA_VERSION = 4;

let database: SQLiteDatabase | null = null;

/** True only when the native backup-excluded storage directory is available. */
export function isPrivateStorageAvailable(): boolean {
  return getPrivateDirectory() !== null;
}

/**
 * Opens the private, backup-excluded database. It holds listening history,
 * statistics, sync outboxes, relink archive and similar-queue offers — nothing
 * here is ever included in device backups. Never falls back to a backed-up or
 * temporary directory.
 */
export function getPrivateDatabase(): SQLiteDatabase {
  if (database) return database;

  const directory = getPrivateDirectory();
  if (!directory) throw new Error('Private storage is unavailable');
  const opened = openDatabaseSync(PRIVATE_DB_NAME, {}, directory);

  opened.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS song_stats (
      identity_key TEXT PRIMARY KEY NOT NULL,
      song_id TEXT,
      play_count INTEGER NOT NULL DEFAULT 0,
      skip_count INTEGER NOT NULL DEFAULT 0,
      last_played_at INTEGER,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS play_log (
      id TEXT PRIMARY KEY NOT NULL,
      song_id TEXT,
      identity_key TEXT NOT NULL,
      title TEXT NOT NULL,
      artist_name TEXT NOT NULL,
      release_name TEXT,
      recording_mbid TEXT,
      release_mbid TEXT,
      artist_mbids TEXT,
      duration_seconds INTEGER,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      listened_seconds REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS play_log_started_at_idx ON play_log(started_at);
    CREATE INDEX IF NOT EXISTS play_log_status_idx ON play_log(status);
    CREATE TABLE IF NOT EXISTS favorite_relink_archive (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identity_key TEXT NOT NULL,
      uri TEXT NOT NULL,
      duration_seconds INTEGER,
      track_number INTEGER,
      disc_number INTEGER,
      archived_at INTEGER NOT NULL,
      UNIQUE(identity_key, uri)
    );
    CREATE TABLE IF NOT EXISTS similar_queue_offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      song_id TEXT,
      offered_at INTEGER NOT NULL
    );
    ${LISTENBRAINZ_SCHEMA}
    ${DISCOVER_SCHEMA}
    ${ENGLISH_TITLE_SCHEMA}
    ${NAME_MATCH_SCHEMA}
    ${WAITING_FAVORITES_SCHEMA}
    PRAGMA user_version = ${SCHEMA_VERSION};
  `);

  database = opened;
  return opened;
}

export type SongStats = {
  playCount: number;
  skipCount: number;
  lastPlayedAt: number | null;
};

type SongStatsRow = {
  identity_key: string;
  play_count: number;
  skip_count: number;
  last_played_at: number | null;
};

export function getSongStats(identityKey: string): SongStats | null {
  if (!isPrivateStorageAvailable()) return null;
  const row = getPrivateDatabase().getFirstSync<SongStatsRow>(
    `SELECT identity_key, play_count, skip_count, last_played_at
     FROM song_stats WHERE identity_key = ?`,
    identityKey,
  );
  if (!row) return null;
  return {
    playCount: row.play_count,
    skipCount: row.skip_count,
    lastPlayedAt: row.last_played_at,
  };
}

export function getAllSongStats(): Map<string, SongStats> {
  if (!isPrivateStorageAvailable()) return new Map();
  const rows = getPrivateDatabase().getAllSync<SongStatsRow>(
    `SELECT identity_key, play_count, skip_count, last_played_at FROM song_stats`,
  );
  return new Map(
    rows.map(row => [
      row.identity_key,
      {
        playCount: row.play_count,
        skipCount: row.skip_count,
        lastPlayedAt: row.last_played_at,
      },
    ]),
  );
}

export function recordPlayStart(input: {
  identityKey: string;
  songId: string | null;
  startedAt: number;
}): void {
  const now = Date.now();
  getPrivateDatabase().runSync(
    `INSERT INTO song_stats
       (identity_key, song_id, play_count, skip_count, last_played_at, updated_at)
     VALUES (?, ?, 0, 0, ?, ?)
     ON CONFLICT(identity_key) DO UPDATE SET
       song_id = excluded.song_id,
       last_played_at = excluded.last_played_at,
       updated_at = excluded.updated_at`,
    input.identityKey,
    input.songId,
    input.startedAt,
    now,
  );
}

export function incrementCompletedPlay(identityKey: string): void {
  getPrivateDatabase().runSync(
    `INSERT INTO song_stats
       (identity_key, play_count, skip_count, last_played_at, updated_at)
     VALUES (?, 1, 0, NULL, ?)
     ON CONFLICT(identity_key) DO UPDATE SET
       play_count = song_stats.play_count + 1,
       updated_at = excluded.updated_at`,
    identityKey,
    Date.now(),
  );
}

export function incrementSkip(identityKey: string): void {
  getPrivateDatabase().runSync(
    `INSERT INTO song_stats
       (identity_key, play_count, skip_count, last_played_at, updated_at)
     VALUES (?, 0, 1, NULL, ?)
     ON CONFLICT(identity_key) DO UPDATE SET
       skip_count = song_stats.skip_count + 1,
       updated_at = excluded.updated_at`,
    identityKey,
    Date.now(),
  );
}

export type PlayLogStatus =
  | 'in_progress'
  | 'completed'
  | 'skipped'
  | 'ended_early'
  | 'interrupted';

export type PlayLogSnapshot = {
  id: string;
  songId: string | null;
  identityKey: string;
  title: string;
  artistName: string;
  releaseName: string | null;
  recordingMbid: string | null;
  releaseMbid: string | null;
  artistMbidsJson: string | null;
  durationSeconds: number | null;
};

export function createPlayLogEntry(
  snapshot: PlayLogSnapshot,
  startedAt: number,
): string {
  const id = snapshot.id || randomUUID();
  getPrivateDatabase().runSync(
    `INSERT INTO play_log (
       id, song_id, identity_key, title, artist_name, release_name,
       recording_mbid, release_mbid, artist_mbids, duration_seconds,
       started_at, listened_seconds, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'in_progress')`,
    id,
    snapshot.songId,
    snapshot.identityKey,
    snapshot.title,
    snapshot.artistName,
    snapshot.releaseName,
    snapshot.recordingMbid,
    snapshot.releaseMbid,
    snapshot.artistMbidsJson,
    snapshot.durationSeconds,
    startedAt,
  );
  return id;
}

export function updatePlayLogProgress(
  id: string,
  listenedSeconds: number,
  endedAt?: number,
): void {
  if (endedAt != null) {
    getPrivateDatabase().runSync(
      `UPDATE play_log SET listened_seconds = ?, ended_at = ? WHERE id = ?`,
      listenedSeconds,
      endedAt,
      id,
    );
    return;
  }
  getPrivateDatabase().runSync(
    `UPDATE play_log SET listened_seconds = ? WHERE id = ?`,
    listenedSeconds,
    id,
  );
}

export function completePlayLogEntry(
  id: string,
  completedAt: number,
  listenedSeconds: number,
): void {
  getPrivateDatabase().runSync(
    `UPDATE play_log
     SET status = 'completed', completed_at = ?, listened_seconds = ?
     WHERE id = ? AND status = 'in_progress'`,
    completedAt,
    listenedSeconds,
    id,
  );
}

export function finishPlayLogEntry(input: {
  id: string;
  status: Exclude<PlayLogStatus, 'in_progress'>;
  endedAt: number;
  listenedSeconds: number;
  completedAt?: number | null;
}): void {
  getPrivateDatabase().runSync(
    `UPDATE play_log
     SET status = ?, ended_at = ?, listened_seconds = ?,
         completed_at = COALESCE(completed_at, ?)
     WHERE id = ?`,
    input.status,
    input.endedAt,
    input.listenedSeconds,
    input.completedAt ?? null,
    input.id,
  );
}

/** App killed mid-play: the stale row is not a skip and not a play. */
export function finalizeInterruptedPlayLogs(now: number): void {
  getPrivateDatabase().runSync(
    `UPDATE play_log
     SET status = 'interrupted', ended_at = COALESCE(ended_at, ?)
     WHERE status = 'in_progress'`,
    now,
  );
}

export type FavoriteArchiveEntry = {
  id: number;
  uri: string;
  baseKey: string;
  durationSeconds: number | null;
  trackNumber: number | null;
  discNumber: number | null;
};

export function archiveFavoriteEntries(
  entries: readonly {
    identityKey: string;
    uri: string;
    durationSeconds: number | null;
    trackNumber: number | null;
    discNumber: number | null;
  }[],
  archivedAt: number,
): void {
  if (entries.length === 0 || !isPrivateStorageAvailable()) return;
  const db = getPrivateDatabase();
  db.withTransactionSync(() => {
    for (const entry of entries) {
      db.runSync(
        `INSERT INTO favorite_relink_archive
           (identity_key, uri, duration_seconds, track_number, disc_number, archived_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(identity_key, uri) DO UPDATE SET
           duration_seconds = excluded.duration_seconds,
           track_number = excluded.track_number,
           disc_number = excluded.disc_number,
           archived_at = excluded.archived_at`,
        entry.identityKey,
        entry.uri,
        entry.durationSeconds,
        entry.trackNumber,
        entry.discNumber,
        archivedAt,
      );
    }
  });
}

type ArchiveRow = {
  id: number;
  identity_key: string;
  uri: string;
  duration_seconds: number | null;
  track_number: number | null;
  disc_number: number | null;
};

export function readFavoriteArchiveEntries(): FavoriteArchiveEntry[] {
  if (!isPrivateStorageAvailable()) return [];
  const rows = getPrivateDatabase().getAllSync<ArchiveRow>(
    `SELECT id, identity_key, uri, duration_seconds, track_number, disc_number
     FROM favorite_relink_archive`,
  );
  return rows.map(row => ({
    id: row.id,
    uri: row.uri,
    baseKey: row.identity_key,
    durationSeconds: row.duration_seconds,
    trackNumber: row.track_number,
    discNumber: row.disc_number,
  }));
}

export function deleteFavoriteArchiveEntry(id: number): void {
  if (!isPrivateStorageAvailable()) return;
  getPrivateDatabase().runSync(
    `DELETE FROM favorite_relink_archive WHERE id = ?`,
    id,
  );
}

export const SIMILAR_OFFER_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Remembers songs offered by similar queues so repeat seeds vary. */
export function recordSimilarOffers(
  songIds: readonly string[],
  offeredAt: number,
): void {
  if (!isPrivateStorageAvailable() || songIds.length === 0) return;
  const db = getPrivateDatabase();
  const unique = [...new Set(songIds)];
  db.withTransactionSync(() => {
    for (const songId of unique) {
      db.runSync(
        `INSERT INTO similar_queue_offers (song_id, offered_at)
         VALUES (?, ?)`,
        songId,
        offeredAt,
      );
    }
    db.runSync(
      `DELETE FROM similar_queue_offers WHERE offered_at < ?`,
      offeredAt - SIMILAR_OFFER_WINDOW_MS,
    );
  });
}

export type SimilarOfferInfo = {
  count: number;
  lastOfferedAt: number;
};

type SimilarOfferRow = {
  song_id: string;
  offer_count: number;
  last_offered_at: number;
};

export function getRecentSimilarOffers(
  offeredAfter: number,
): Map<string, SimilarOfferInfo> {
  if (!isPrivateStorageAvailable()) return new Map();
  const rows = getPrivateDatabase().getAllSync<SimilarOfferRow>(
    `SELECT song_id, COUNT(*) AS offer_count, MAX(offered_at) AS last_offered_at
     FROM similar_queue_offers
     WHERE offered_at >= ? AND song_id IS NOT NULL
     GROUP BY song_id`,
    offeredAfter,
  );
  return new Map(
    rows.map(row => [
      row.song_id,
      { count: row.offer_count, lastOfferedAt: row.last_offered_at },
    ]),
  );
}

/** Most recent distinct played tracks, newest first, for queue exclusion. */
export function getRecentPlayedSongs(
  limit = 25,
): { songId: string | null; identityKey: string }[] {
  if (!isPrivateStorageAvailable()) return [];
  const rows = getPrivateDatabase().getAllSync<{
    song_id: string | null;
    identity_key: string;
  }>(
    `SELECT song_id, identity_key, MAX(started_at) AS last_started
     FROM play_log
     GROUP BY COALESCE(song_id, identity_key)
     ORDER BY last_started DESC
     LIMIT ?`,
    limit,
  );
  return rows.map(row => ({
    songId: row.song_id,
    identityKey: row.identity_key,
  }));
}

/**
 * Wipes local listening history and counters. Favorites archive rows and
 * everything outside the private database (Favorites, playlists) stay.
 */
export function clearListeningHistory(): void {
  if (!isPrivateStorageAvailable()) return;
  const db = getPrivateDatabase();
  db.withTransactionSync(() => {
    db.execSync(`
      DELETE FROM play_log;
      DELETE FROM song_stats;
      DELETE FROM similar_queue_offers;
      DELETE FROM lb_listens;
      DELETE FROM imported_plays;
    `);
  });
}
