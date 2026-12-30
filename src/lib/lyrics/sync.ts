import type { FoundLyrics } from './pick';
import type { LyricsFile } from './read';

export type LyricsQueueDependencies = {
  signatures(): Promise<Map<string, string>>;
  save(
    uri: string,
    signature: string,
    result: FoundLyrics | null,
  ): Promise<void>;
  remove(uri: string): Promise<void>;
  read(file: LyricsFile): Promise<FoundLyrics | null>;
  /** Gives rendering and audio room between files. */
  pause(): Promise<void>;
};

export function lyricsSignature(file: LyricsFile): string {
  const { sidecar } = file;
  return JSON.stringify([
    file.size,
    file.lastModified,
    sidecar ? [sidecar.uri, sidecar.size, sidecar.lastModified] : null,
  ]);
}

/**
 * Reads lyrics of new and changed files, one at a time. Stopped by a restart or
 * a cancel, it resumes on the next walk because finished songs are stored.
 */
export function createLyricsQueue(deps: LyricsQueueDependencies) {
  const waiting = new Map<string, LyricsFile>();
  let running: Promise<void> | null = null;
  let epoch = 0;
  /** Songs in the library at the last removal. */
  let live: ReadonlySet<string> = new Set();

  async function drain() {
    let stored = new Map<string, string>();
    let storedFor = -1;
    // Entries added while this runs, or set again, are visited too.
    for (const [uri, file] of waiting) {
      waiting.delete(uri);
      const startedIn = epoch;
      // Songs may have been deleted since the last read of the signatures.
      if (storedFor !== startedIn) {
        stored = await deps.signatures();
        storedFor = startedIn;
      }
      const signature = lyricsSignature(file);
      const previous = stored.get(uri);
      if (previous === signature) continue;
      try {
        const result = await deps.read(file);
        if (startedIn !== epoch) {
          // Songs were removed during the read. Read this one again if it stays.
          if (live.has(uri)) waiting.set(uri, file);
          continue;
        }
        await deps.save(uri, signature, result);
        stored.set(uri, signature);
      } catch (error) {
        console.warn(`[Lyrics] Could not read ${uri}:`, error);
        // Old lyrics of a changed file must not stay searchable.
        if (previous !== undefined) {
          await deps.remove(uri);
          stored.delete(uri);
        }
      }
      await deps.pause();
    }
  }

  return {
    /** Resolves when the queue is empty. */
    add(files: readonly LyricsFile[]): Promise<void> {
      for (const file of files) waiting.set(file.uri, file);
      running ??= drain()
        .catch(error => console.warn('[Lyrics] Indexing stopped:', error))
        .finally(() => {
          running = null;
        });
      return running;
    },
    /** Forgets files of songs that left the library. */
    retain(liveUris: ReadonlySet<string>): void {
      epoch += 1;
      live = liveUris;
      for (const uri of waiting.keys()) {
        if (!liveUris.has(uri)) waiting.delete(uri);
      }
    },
  };
}
