import { type ListenInfo, type TrackInfo, favoriteKey } from './payload';

/**
 * ListenBrainz tables. They live in the private, backup-excluded database and
 * nowhere else.
 */
export const LISTENBRAINZ_SCHEMA = `
  CREATE TABLE IF NOT EXISTS lb_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  -- Plays restored from a backup file. They are never uploaded.
  CREATE TABLE IF NOT EXISTS imported_plays (
    play_log_id TEXT PRIMARY KEY NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lb_listens (
    play_log_id TEXT PRIMARY KEY NOT NULL,
    sent INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS lb_feedback (
    stable_key TEXT PRIMARY KEY NOT NULL,
    artist TEXT NOT NULL,
    title TEXT NOT NULL,
    release_name TEXT,
    recording_mbid TEXT,
    recording_msid TEXT,
    score INTEGER NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    state TEXT NOT NULL DEFAULT 'pending'
  );
  CREATE TABLE IF NOT EXISTS lb_recommendations (
    position INTEGER PRIMARY KEY,
    item TEXT NOT NULL
  );
`;

/** The slice of expo-sqlite used here, so tests can run the same SQL. */
export type SqlDatabase = {
  runSync(sql: string, ...params: (string | number | null)[]): unknown;
  getAllSync<T>(sql: string, ...params: (string | number | null)[]): T[];
  getFirstSync<T>(sql: string, ...params: (string | number | null)[]): T | null;
};

export type MetaKey =
  | 'username'
  | 'lastUsername'
  | 'paused'
  | 'authError'
  | 'offerShown'
  | 'recommendationsFetchedAt'
  | 'lastError';

export type PendingListen = ListenInfo & { playLogId: string };

export type Recommendation = {
  recordingMbid: string;
  score: number;
  title: string;
  artist: string;
  firstArtist: string | null;
  release: string | null;
  releaseMbid: string | null;
  artistMbid: string | null;
  year: number | null;
};

export type FeedbackRow = TrackInfo & {
  id: number;
  recordingMsid: string | null;
  score: number;
  revision: number;
};

type ListenRow = {
  id: string;
  artist: string;
  title: string;
  release: string | null;
  recordingMbid: string | null;
  releaseMbid: string | null;
  artistMbids: string | null;
  durationSeconds: number | null;
  startedAt: number;
};

function parseMbids(json: string | null): string[] {
  if (!json) return [];
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function createListenBrainzStore(db: SqlDatabase) {
  const count = (sql: string) => db.getFirstSync<{ n: number }>(sql)?.n ?? 0;

  const notQueued = `
    FROM play_log p
    WHERE p.completed_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM lb_listens l WHERE l.play_log_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM imported_plays i WHERE i.play_log_id = p.id)`;

  // Re-key rows written with the old separator. Does nothing once done.
  for (const row of db.getAllSync<TrackInfo & { id: number }>(
    `SELECT rowid AS id, artist, title, release_name AS release,
       recording_mbid AS recordingMbid
     FROM lb_feedback WHERE instr(stable_key, char(31)) = 0`,
  )) {
    db.runSync(
      'UPDATE OR REPLACE lb_feedback SET stable_key = ? WHERE rowid = ?',
      favoriteKey(row),
      row.id,
    );
  }

  return {
    getMeta(key: MetaKey): string | null {
      return (
        db.getFirstSync<{ value: string }>(
          'SELECT value FROM lb_meta WHERE key = ?',
          key,
        )?.value ?? null
      );
    },
    setMeta(key: MetaKey, value: string | null): void {
      if (value === null) {
        db.runSync('DELETE FROM lb_meta WHERE key = ?', key);
        return;
      }
      db.runSync(
        `INSERT INTO lb_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        key,
        value,
      );
    },

    /** Only completed plays can ever be queued. */
    queueListen(playLogId: string): void {
      db.runSync(
        `INSERT OR IGNORE INTO lb_listens (play_log_id)
         SELECT id FROM play_log WHERE id = ? AND completed_at IS NOT NULL
           AND id NOT IN (SELECT play_log_id FROM imported_plays)`,
        playLogId,
      );
    },
    countHistory(): number {
      return count(`SELECT COUNT(*) AS n ${notQueued}`);
    },
    queueHistory(): void {
      db.runSync(
        `INSERT INTO lb_listens (play_log_id) SELECT p.id ${notQueued}`,
      );
    },
    pendingListens(limit: number): PendingListen[] {
      return db
        .getAllSync<ListenRow>(
          `SELECT p.id AS id, p.artist_name AS artist, p.title AS title,
             p.release_name AS release, p.recording_mbid AS recordingMbid,
             p.release_mbid AS releaseMbid, p.artist_mbids AS artistMbids,
             p.duration_seconds AS durationSeconds, p.started_at AS startedAt
           FROM lb_listens l JOIN play_log p ON p.id = l.play_log_id
           WHERE l.sent = 0 ORDER BY p.started_at LIMIT ?`,
          limit,
        )
        .map(row => ({
          playLogId: row.id,
          artist: row.artist,
          title: row.title,
          release: row.release,
          recordingMbid: row.recordingMbid,
          releaseMbid: row.releaseMbid,
          artistMbids: parseMbids(row.artistMbids),
          durationSeconds: row.durationSeconds,
          startedAtMs: row.startedAt,
        }));
    },
    markListenSent(playLogId: string): void {
      db.runSync(
        'UPDATE lb_listens SET sent = 1 WHERE play_log_id = ?',
        playLogId,
      );
    },
    /** 2: never uploaded, because it was rejected or has no usable tags. */
    markListenSkipped(playLogId: string): void {
      db.runSync(
        'UPDATE lb_listens SET sent = 2 WHERE play_log_id = ?',
        playLogId,
      );
    },
    sentListens(
      limit: number,
    ): { artist: string; title: string; startedAtMs: number }[] {
      return db.getAllSync(
        `SELECT p.artist_name AS artist, p.title AS title,
           p.started_at AS startedAtMs
         FROM lb_listens l JOIN play_log p ON p.id = l.play_log_id
         WHERE l.sent = 1 ORDER BY p.started_at DESC LIMIT ?`,
        limit,
      );
    },
    sentFavorites(): { artist: string; title: string; score: number }[] {
      return db.getAllSync(
        `SELECT artist, title, score FROM lb_feedback
         WHERE state = 'sent' ORDER BY rowid DESC`,
      );
    },
    countPendingListens(): number {
      return count('SELECT COUNT(*) AS n FROM lb_listens WHERE sent = 0');
    },
    clearListens(): void {
      db.runSync('DELETE FROM lb_listens');
    },

    /** Latest state per track; the revision guards against in-flight sends. */
    putFeedback(track: TrackInfo, score: number): void {
      db.runSync(
        `INSERT INTO lb_feedback
           (stable_key, artist, title, release_name, recording_mbid, score)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(stable_key) DO UPDATE SET
           score = excluded.score,
           -- Revoke under the ID it was sent or imported with.
           recording_mbid = CASE WHEN recording_msid IS NULL
             THEN COALESCE(recording_mbid, excluded.recording_mbid)
             ELSE recording_mbid END,
           revision = revision + 1,
           state = 'pending'`,
        favoriteKey(track),
        track.artist,
        track.title,
        track.release,
        track.recordingMbid,
        score,
      );
    },
    hasFavoriteQueued(track: TrackInfo): boolean {
      return (
        db.getFirstSync(
          'SELECT 1 AS n FROM lb_feedback WHERE stable_key = ? AND score = 1',
          favoriteKey(track),
        ) != null
      );
    },
    /** ListenBrainz already has this one: record it as sent. */
    markImported(
      track: TrackInfo,
      recordingMbid: string | null,
      recordingMsid: string | null,
    ): void {
      db.runSync(
        `INSERT INTO lb_feedback
           (stable_key, artist, title, release_name, recording_mbid,
            recording_msid, score, state)
         VALUES (?, ?, ?, ?, ?, ?, 1, 'sent')
         ON CONFLICT(stable_key) DO UPDATE SET
           score = 1,
           recording_mbid = excluded.recording_mbid,
           recording_msid = excluded.recording_msid,
           revision = revision + 1,
           state = 'sent'`,
        favoriteKey(track),
        track.artist,
        track.title,
        track.release,
        recordingMbid,
        recordingMsid,
      );
    },
    isRemovalPending(track: TrackInfo): boolean {
      return (
        db.getFirstSync(
          `SELECT 1 AS n FROM lb_feedback
           WHERE stable_key = ? AND score = 0 AND state != 'sent'`,
          favoriteKey(track),
        ) != null
      );
    },
    pendingFeedback(): FeedbackRow[] {
      return db.getAllSync<FeedbackRow>(
        `SELECT rowid AS id, artist, title, release_name AS release,
           recording_mbid AS recordingMbid, recording_msid AS recordingMsid,
           score, revision
         FROM lb_feedback WHERE state = 'pending'`,
      );
    },
    setFeedbackIds(row: FeedbackRow): void {
      db.runSync(
        `UPDATE lb_feedback SET recording_mbid = ?, recording_msid = ?
         WHERE rowid = ?`,
        row.recordingMbid,
        row.recordingMsid,
        row.id,
      );
    },
    /** A newer toggle bumps the revision, so it stays pending. */
    finishFeedback(row: FeedbackRow, state: 'sent' | 'unresolved'): void {
      db.runSync(
        `UPDATE lb_feedback SET state = ?
         WHERE rowid = ? AND revision = ?`,
        state,
        row.id,
        row.revision,
      );
    },
    /** A newly sent listen may give an unmatched favorite an MSID. */
    retryUnresolved(artist: string, title: string): void {
      db.runSync(
        `UPDATE lb_feedback SET state = 'pending'
         WHERE state = 'unresolved' AND artist = ? AND title = ?`,
        artist,
        title,
      );
    },
    countFeedback(state: 'pending' | 'unresolved'): number {
      return count(
        `SELECT COUNT(*) AS n FROM lb_feedback WHERE state = '${state}'`,
      );
    },

    replaceRecommendations(items: readonly Recommendation[]): void {
      db.runSync('DELETE FROM lb_recommendations');
      items.forEach((item, position) => {
        db.runSync(
          'INSERT INTO lb_recommendations (position, item) VALUES (?, ?)',
          position,
          JSON.stringify(item),
        );
      });
    },
    recommendations(): Recommendation[] {
      return db
        .getAllSync<{ item: string }>(
          'SELECT item FROM lb_recommendations ORDER BY position',
        )
        .map(row => JSON.parse(row.item) as Recommendation);
    },

    /** Disconnect: unsent items go; sent markers stay for the same account. */
    dropPending(): void {
      db.runSync('DELETE FROM lb_listens WHERE sent = 0');
      db.runSync("DELETE FROM lb_feedback WHERE state <> 'sent'");
    },
    /** A different account starts from nothing. */
    resetAccount(): void {
      db.runSync('DELETE FROM lb_listens');
      db.runSync('DELETE FROM lb_feedback');
      db.runSync('DELETE FROM lb_recommendations');
      db.runSync("DELETE FROM lb_meta WHERE key = 'recommendationsFetchedAt'");
    },
  };
}

export type ListenBrainzStore = ReturnType<typeof createListenBrainzStore>;
