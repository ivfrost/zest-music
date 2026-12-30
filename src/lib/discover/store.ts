import type { Recommendation, SqlDatabase } from '@/lib/listenbrainz/store';

/** The user's own choices. They live in the private database only. */
export const DISCOVER_SCHEMA = `
  CREATE TABLE IF NOT EXISTS discover_items (
    recording_mbid TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL,
    item TEXT NOT NULL,
    song_id TEXT,
    saved_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS discover_links (
    cache_key TEXT PRIMARY KEY NOT NULL,
    urls TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`;

/** 'matched' is a wishlist item that turned up in the library. */
export type ItemKind = 'wishlist' | 'hidden' | 'matched';

export type DiscoverItem = Recommendation & { songId: string | null };

export function createDiscoverStore(db: SqlDatabase) {
  return {
    list(kind: ItemKind): DiscoverItem[] {
      return db
        .getAllSync<{ item: string; songId: string | null }>(
          `SELECT item, song_id AS songId FROM discover_items
           WHERE kind = ? ORDER BY saved_at DESC`,
          kind,
        )
        .map(row => ({
          ...(JSON.parse(row.item) as Recommendation),
          songId: row.songId,
        }));
    },
    save(kind: 'wishlist' | 'hidden', item: Recommendation, now: number): void {
      db.runSync(
        `INSERT OR REPLACE INTO discover_items
           (recording_mbid, kind, item, song_id, saved_at)
         VALUES (?, ?, ?, NULL, ?)`,
        item.recordingMbid,
        kind,
        JSON.stringify(item),
        now,
      );
    },
    remove(recordingMbid: string): void {
      db.runSync(
        'DELETE FROM discover_items WHERE recording_mbid = ?',
        recordingMbid,
      );
    },
    /** Moves wishlist items that are now in the library. Returns the count. */
    matchWishlist(find: (item: Recommendation) => string | null): number {
      let matched = 0;
      for (const item of this.list('wishlist')) {
        const songId = find(item);
        if (!songId) continue;
        db.runSync(
          `UPDATE discover_items SET kind = 'matched', song_id = ?
           WHERE recording_mbid = ?`,
          songId,
          item.recordingMbid,
        );
        matched += 1;
      }
      return matched;
    },
    getLinks(cacheKey: string, now: number): string[] | null {
      const row = db.getFirstSync<{ urls: string }>(
        'SELECT urls FROM discover_links WHERE cache_key = ? AND expires_at > ?',
        cacheKey,
        now,
      );
      return row ? (JSON.parse(row.urls) as string[]) : null;
    },
    putLinks(cacheKey: string, urls: string[], expiresAt: number): void {
      db.runSync(
        'INSERT OR REPLACE INTO discover_links VALUES (?, ?, ?)',
        cacheKey,
        JSON.stringify(urls),
        expiresAt,
      );
    },
  };
}

export type DiscoverStore = ReturnType<typeof createDiscoverStore>;
