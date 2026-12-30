import { STORAGE_KEYS, storage } from '@/lib/storage';
import type { Artist } from '@/types/artists';
import type { ReleaseSummary } from '@/types/releases';
import type { Song } from '@/types/songs';

export type LibrarySnapshot = {
  songs: Song[];
  artists: Artist[];
  releases: ReleaseSummary[];
};

function isLibrarySnapshot(value: unknown): value is LibrarySnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Partial<LibrarySnapshot>;
  return (
    Array.isArray(snapshot.songs) &&
    Array.isArray(snapshot.artists) &&
    Array.isArray(snapshot.releases)
  );
}

/**
 * Snapshots live in backed-up app storage, so they must never carry listening
 * history. Stats are reloaded from the private database.
 */
function stripListeningStats(snapshot: LibrarySnapshot): LibrarySnapshot {
  return {
    ...snapshot,
    songs: snapshot.songs.map(song => ({
      ...song,
      playCount: 0,
      skipCount: 0,
      lastPlayedAt: null,
      identityKey: song.identityKey ?? '',
    })),
  };
}

export async function loadLibrarySnapshot(): Promise<LibrarySnapshot | null> {
  try {
    const json = await storage.getItem(STORAGE_KEYS.librarySnapshot);
    if (!json) return null;
    const value: unknown = JSON.parse(json);
    return isLibrarySnapshot(value) ? stripListeningStats(value) : null;
  } catch {
    return null;
  }
}

export async function saveLibrarySnapshot(
  snapshot: LibrarySnapshot,
): Promise<void> {
  try {
    await storage.setItem(
      STORAGE_KEYS.librarySnapshot,
      JSON.stringify(stripListeningStats(snapshot)),
    );
  } catch (error) {
    console.warn('Could not save library snapshot:', error);
  }
}

/** Rewrites an old snapshot once so backups stop carrying legacy play counts. */
export async function sanitizeStoredLibrarySnapshot(): Promise<void> {
  const snapshot = await loadLibrarySnapshot();
  if (snapshot) await saveLibrarySnapshot(snapshot);
}
