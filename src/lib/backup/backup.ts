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

/** Imported favorites whose songs are not in the library yet. */
export const WAITING_FAVORITES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS waiting_favorites (
    key TEXT PRIMARY KEY NOT NULL,
    data TEXT NOT NULL
  );
`;

const favoriteKey = (favorite: BackupFavorite) =>
  favorite.identityKey ?? JSON.stringify([favorite.title, favorite.artists]);

export function readWaitingFavorites(db: SqlDatabase): BackupFavorite[] {
  return db
    .getAllSync<{ data: string }>('SELECT data FROM waiting_favorites')
    .map(row => FavoriteSchema.parse(JSON.parse(row.data)));
}

/**
 * Removes only what was handled, so that an import running at the same time
 * as a scan does not lose what it has just stored.
 */
function saveWaitingFavorites(
  db: SqlDatabase,
  handled: readonly BackupFavorite[],
  waiting: readonly BackupFavorite[],
) {
  const keep = new Set(waiting.map(favoriteKey));
  db.runSync('BEGIN');
  try {
    for (const favorite of handled) {
      const key = favoriteKey(favorite);
      if (keep.has(key)) continue;
      db.runSync('DELETE FROM waiting_favorites WHERE key = ?', key);
    }
    for (const favorite of waiting) {
      db.runSync(
        'INSERT OR REPLACE INTO waiting_favorites (key, data) VALUES (?, ?)',
        favoriteKey(favorite),
        JSON.stringify(favorite),
      );
    }
    db.runSync('COMMIT');
  } catch (error) {
    db.runSync('ROLLBACK');
    throw error;
  }
}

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

/** Splits favorites into those to add now and those to keep for later. */
export function planFavoriteRestore(
  favorites: readonly BackupFavorite[],
  library: readonly LibrarySong[],
  favorited: ReadonlySet<string>,
): {
  add: { songId: string; addedAt: number | null }[];
  waiting: BackupFavorite[];
} {
  const byIdentity = new Map(
    library.flatMap(song =>
      song.identityKey ? [[song.identityKey, song.songId] as const] : [],
    ),
  );
  const find = createMatcher(library);
  const add: { songId: string; addedAt: number | null }[] = [];
  const waiting = new Map<string, BackupFavorite>();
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
      waiting.set(favoriteKey(favorite), favorite);
      continue;
    }
    if (seen.has(songId)) continue;
    seen.add(songId);
    add.push({ songId, addedAt: favorite.addedAt });
  }
  return { add, waiting: [...waiting.values()] };
}

/**
 * Adds what the library has, from these favorites and those already waiting,
 * and keeps the rest for after a later scan. Nothing stops waiting until every
 * addition has succeeded.
 */
export async function restoreFavorites(
  db: SqlDatabase,
  incoming: readonly BackupFavorite[],
  library: readonly LibrarySong[],
  favorited: ReadonlySet<string>,
  add: (songId: string, addedAt: number | null) => Promise<unknown>,
): Promise<{ added: number; waiting: number }> {
  const favorites = [...readWaitingFavorites(db), ...incoming];
  if (favorites.length === 0) return { added: 0, waiting: 0 };
  const plan = planFavoriteRestore(favorites, library, favorited);
  for (const { songId, addedAt } of plan.add) await add(songId, addedAt);
  saveWaitingFavorites(db, favorites, plan.waiting);
  return { added: plan.add.length, waiting: plan.waiting.length };
}

export const count = (n: number, one: string) =>
  `${n} ${one}${n === 1 ? '' : 's'}`;

export function importMessage(result: {
  libraryEmpty: boolean;
  added: number;
  plays: number;
  waiting: number;
}): string {
  const { added, plays, waiting } = result;
  if (result.libraryEmpty) {
    const reminder = waiting
      ? `Add your music folder next, and your ${count(waiting, 'favorite')} will appear on their own.`
      : 'Add your music folder next.';
    return `Added ${count(plays, 'play')}. ${reminder}`;
  }
  const done =
    added === 0 && plays === 0
      ? 'Everything in that file that matches your library is already here.'
      : `Added ${count(added, 'favorite')} and ${count(plays, 'play')}.`;
  if (!waiting) return done;
  const song = waiting === 1 ? 'its song is' : 'their songs are';
  return `${done} ${count(waiting, 'favorite')} will be added when ${song} found.`;
}
