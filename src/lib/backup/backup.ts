/**
 * The backup file: Favorites and listening data, in a place the user picks.
 * It never holds the ListenBrainz token, and restoring only adds.
 */
import { createMatcher } from '@/lib/discover/matching';
import type { SqlDatabase } from '@/lib/listenbrainz/store';
import { z } from 'zod';

const text = z.string().nullable();
const number = z.number().nullable();

const FavoriteSchema = z.object({
  identityKey: text,
  title: z.string(),
  artists: z.array(z.string()),
  recordingMbid: text,
  addedAt: number,
});

const PlaySchema = z.object({
  id: z.string(),
  identity_key: z.string(),
  title: z.string(),
  artist_name: z.string(),
  release_name: text,
  recording_mbid: text,
  release_mbid: text,
  artist_mbids: text,
  duration_seconds: number,
  started_at: z.number(),
  ended_at: number,
  listened_seconds: z.number(),
  status: z.enum(['completed', 'skipped', 'ended_early', 'interrupted']),
  completed_at: number,
});

const StatsSchema = z.object({
  identity_key: z.string(),
  play_count: z.number().int().min(0),
  skip_count: z.number().int().min(0),
  last_played_at: number,
});

export const BackupSchema = z.object({
  app: z.literal('zest-music'),
  version: z.literal(1),
  exportedAt: z.number(),
  favorites: z.array(FavoriteSchema),
  plays: z.array(PlaySchema),
  stats: z.array(StatsSchema),
});

export type Backup = z.infer<typeof BackupSchema>;
export type BackupFavorite = z.infer<typeof FavoriteSchema>;

const PLAY_COLUMNS = Object.keys(PlaySchema.shape) as (keyof z.infer<
  typeof PlaySchema
>)[];

export function readListening(
  db: SqlDatabase,
): Pick<Backup, 'plays' | 'stats'> {
  return {
    plays: db.getAllSync<Backup['plays'][number]>(
      `SELECT ${PLAY_COLUMNS.join(', ')} FROM play_log
       WHERE status != 'in_progress' ORDER BY started_at`,
    ),
    stats: db.getAllSync<Backup['stats'][number]>(
      `SELECT identity_key, play_count, skip_count, last_played_at
       FROM song_stats`,
    ),
  };
}

/** Null when the file is not a backup this version can read. */
export function parseBackup(raw: string): Backup | null {
  try {
    const parsed = BackupSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Restoring twice changes nothing: plays are keyed by their own ID and counts
 * keep the larger figure instead of adding up. Restored plays are marked so
 * that no sync ever uploads them.
 */
export function restoreListening(
  db: SqlDatabase,
  backup: Pick<Backup, 'plays' | 'stats'>,
): number {
  let added = 0;
  db.runSync('BEGIN');
  try {
    for (const play of backup.plays) {
      if (db.getFirstSync('SELECT 1 FROM play_log WHERE id = ?', play.id)) {
        continue;
      }
      db.runSync(
        'INSERT OR IGNORE INTO imported_plays (play_log_id) VALUES (?)',
        play.id,
      );
      db.runSync(
        `INSERT INTO play_log (${PLAY_COLUMNS.join(', ')})
         VALUES (${PLAY_COLUMNS.map(() => '?').join(', ')})`,
        ...PLAY_COLUMNS.map(column => play[column]),
      );
      added += 1;
    }
    for (const row of backup.stats) {
      db.runSync(
        `INSERT INTO song_stats
           (identity_key, play_count, skip_count, last_played_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(identity_key) DO UPDATE SET
           play_count = max(play_count, excluded.play_count),
           skip_count = max(skip_count, excluded.skip_count),
           last_played_at = nullif(
             max(ifnull(last_played_at, 0), ifnull(excluded.last_played_at, 0)),
             0)`,
        row.identity_key,
        row.play_count,
        row.skip_count,
        row.last_played_at,
        backup.plays.at(-1)?.started_at ?? 0,
      );
    }
    db.runSync('COMMIT');
  } catch (error) {
    db.runSync('ROLLBACK');
    throw error;
  }
  return added;
}

export type LibrarySong = {
  songId: string;
  identityKey: string | null;
  title: string;
  artists: readonly string[];
  recordingMbid: string | null;
};

/** Which backed-up favorites are in the library and not yet in Favorites. */
export function planFavoriteRestore(
  favorites: readonly BackupFavorite[],
  library: readonly LibrarySong[],
  favorited: ReadonlySet<string>,
): { add: { songId: string; addedAt: number | null }[]; unmatched: string[] } {
  const byIdentity = new Map(
    library.flatMap(song =>
      song.identityKey ? [[song.identityKey, song.songId] as const] : [],
    ),
  );
  const find = createMatcher(library);
  const add: { songId: string; addedAt: number | null }[] = [];
  const unmatched: string[] = [];
  const seen = new Set(favorited);

  const oldestFirst = [...favorites].sort(
    (a, b) => (a.addedAt ?? 0) - (b.addedAt ?? 0),
  );
  for (const favorite of oldestFirst) {
    const songId =
      byIdentity.get(favorite.identityKey ?? '') ??
      find({
        recordingMbid: favorite.recordingMbid ?? '',
        title: favorite.title,
        artist: favorite.artists.join(', '),
        firstArtist: favorite.artists[0] ?? null,
      });
    if (!songId) {
      unmatched.push(`${favorite.artists.join(', ')} – ${favorite.title}`);
      continue;
    }
    if (seen.has(songId)) continue;
    seen.add(songId);
    add.push({ songId, addedAt: favorite.addedAt });
  }
  return { add, unmatched };
}
