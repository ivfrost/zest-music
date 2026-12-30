import { openDatabaseAsync } from 'expo-sqlite';
import { getPrivateDirectory } from '../../../modules/private-storage';
import { type LyricsDatabase, ensureLyricsSchema } from './store';

let opening: Promise<LyricsDatabase | null> | null = null;

/**
 * Lyrics stay in their own file in the backup-excluded directory, so indexing
 * never holds a lock that listening history needs. Null where that directory
 * is unavailable.
 */
export function getLyricsDatabase(): Promise<LyricsDatabase | null> {
  opening ??= (async () => {
    const directory = getPrivateDirectory();
    if (!directory) return null;
    const db = await openDatabaseAsync('zestmusic-lyrics', {}, directory);
    await db.execAsync('PRAGMA journal_mode = WAL');
    await ensureLyricsSchema(db);
    return db;
  })().catch(error => {
    console.warn('[Lyrics] Could not open the database:', error);
    opening = null;
    return null;
  });
  return opening;
}
