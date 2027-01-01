import type { SqlDatabase } from '@/lib/listenbrainz/store';
import { IDENTITY_SEPARATOR } from '@/lib/trackIdentity';

/**
 * Identity keys used to be joined with NUL. SQLite stored them in full, but the
 * app read them back cut off after the artist, so every song by an artist shared
 * one set of play counts.
 */

/** Rewrites stored library keys. The bytes are read as a blob, which is whole. */
export function repairLibraryKeys(library: SqlDatabase): void {
  const rows = library.getAllSync<{ id: string; raw: Uint8Array }>(
    `SELECT id, CAST(identity_key AS BLOB) AS raw FROM songs
     WHERE instr(CAST(identity_key AS BLOB), X'00') > 0`,
  );
  const separator = IDENTITY_SEPARATOR.charCodeAt(0);
  for (const row of rows) {
    const bytes = Uint8Array.from(row.raw, byte =>
      byte === 0 ? separator : byte,
    );
    library.runSync(
      'UPDATE songs SET identity_key = CAST(? AS TEXT) WHERE id = ?',
      bytes as unknown as string,
      row.id,
    );
  }
}

/**
 * Gives logged plays their real song key and recounts from the log, which is
 * the only source of play and skip counts. Does nothing once done.
 */
export function repairListeningStats(
  library: SqlDatabase,
  listening: SqlDatabase,
  now: number,
): void {
  const keyBySongId = new Map(
    library
      .getAllSync<{ id: string; key: string }>(
        'SELECT id, identity_key AS key FROM songs WHERE identity_key IS NOT NULL',
      )
      .map(row => [row.id, row.key]),
  );
  const stale = listening
    .getAllSync<{ id: string; songId: string | null }>(
      `SELECT id, song_id AS songId FROM play_log
       WHERE instr(identity_key, char(31)) = 0`,
    )
    .filter(row => row.songId !== null && keyBySongId.has(row.songId));
  if (stale.length === 0) return;

  for (const row of stale) {
    listening.runSync(
      'UPDATE play_log SET identity_key = ? WHERE id = ?',
      keyBySongId.get(row.songId as string) as string,
      row.id,
    );
  }
  listening.runSync('DELETE FROM song_stats');
  listening.runSync(
    `INSERT INTO song_stats
       (identity_key, song_id, play_count, skip_count, last_played_at, updated_at)
     SELECT identity_key, MAX(song_id), SUM(status = 'completed'),
       SUM(status = 'skipped'), MAX(started_at), ?
     FROM play_log GROUP BY identity_key`,
    now,
  );
}

/** A renamed song keeps its plays. Safe to run again after a partial failure. */
export function moveListeningKey(
  listening: SqlDatabase,
  from: string,
  to: string,
  now: number,
): void {
  listening.runSync(
    `INSERT INTO song_stats
       (identity_key, song_id, play_count, skip_count, last_played_at, updated_at)
     SELECT ?, song_id, play_count, skip_count, last_played_at, ?
     FROM song_stats WHERE identity_key = ?
     ON CONFLICT(identity_key) DO UPDATE SET
       play_count = song_stats.play_count + excluded.play_count,
       skip_count = song_stats.skip_count + excluded.skip_count,
       last_played_at = NULLIF(MAX(COALESCE(song_stats.last_played_at, 0),
         COALESCE(excluded.last_played_at, 0)), 0),
       updated_at = excluded.updated_at`,
    to,
    now,
    from,
  );
  listening.runSync('DELETE FROM song_stats WHERE identity_key = ?', from);
  listening.runSync(
    'UPDATE play_log SET identity_key = ? WHERE identity_key = ?',
    to,
    from,
  );
}
