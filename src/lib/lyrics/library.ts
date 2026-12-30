import { getLyricsDatabase } from './database';
import { type LyricsFile, readSongLyrics } from './read';
import { deleteLyrics, getSignatures, pruneLyrics, saveLyrics } from './store';
import { createLyricsQueue } from './sync';

const PAUSE_MS = 16;

async function database() {
  const db = await getLyricsDatabase();
  if (!db) throw new Error('Private storage is unavailable');
  return db;
}

const queue = createLyricsQueue({
  signatures: async () => getSignatures(await database()),
  save: async (uri, signature, result) =>
    saveLyrics(await database(), uri, signature, result),
  remove: async uri => deleteLyrics(await database(), [uri]),
  read: readSongLyrics,
  pause: () => new Promise(resolve => setTimeout(resolve, PAUSE_MS)),
});

/** Indexes the lyrics of walked files in the background. */
export function indexLyrics(files: readonly LyricsFile[]): void {
  void queue.add(files);
}

/** Deletes stored lyrics of songs that are no longer in the library. */
export async function removeLyricsExcept(
  liveUris: ReadonlySet<string>,
): Promise<void> {
  queue.retain(liveUris);
  const db = await getLyricsDatabase();
  if (db) await pruneLyrics(db, liveUris);
}
