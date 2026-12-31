import type { SqlDatabase } from '@/lib/listenbrainz/store';

/** A null title is a remembered miss. Private database only. */
export const ENGLISH_TITLE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS english_titles (
    song_key TEXT PRIMARY KEY NOT NULL,
    title TEXT,
    expires_at INTEGER NOT NULL
  );
`;

export function createTitleStore(db: SqlDatabase) {
  return {
    /** Found titles are kept until removed; misses expire. */
    get(key: string, now: number): { title: string | null } | null {
      return (
        db.getFirstSync<{ title: string | null }>(
          `SELECT title FROM english_titles
           WHERE song_key = ? AND (title IS NOT NULL OR expires_at > ?)`,
          key,
          now,
        ) ?? null
      );
    },
    put(key: string, title: string | null, expiresAt: number): void {
      db.runSync(
        `INSERT OR REPLACE INTO english_titles (song_key, title, expires_at)
         VALUES (?, ?, ?)`,
        key,
        title,
        expiresAt,
      );
    },
    titles(): Map<string, string> {
      const rows = db.getAllSync<{ key: string; title: string }>(
        `SELECT song_key AS key, title FROM english_titles
         WHERE title IS NOT NULL`,
      );
      return new Map(rows.map(row => [row.key, row.title]));
    },
  };
}

export type TitleStore = ReturnType<typeof createTitleStore>;
