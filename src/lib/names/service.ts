import { getPrivateDatabase, isPrivateStorageAvailable } from '@/db/privateDb';
import { USER_AGENT } from '@/lib/http';
import { storeArtwork } from '@/lib/musicScan';
import { musicBrainzQueue } from '@/lib/musicbrainzQueue';
import { getPreferences } from '@/lib/preferences';
import { File } from 'expo-file-system';

import { type NameMatch, createNameFinder } from './match';

const MISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const find = createNameFinder({
  fetch: (url, init) => fetch(url, init),
  userAgent: USER_AGENT,
  queue: musicBrainzQueue,
});

type Row = { query: string; result: string | null; expiresAt: number };

function cached(uri: string): Row | null {
  if (!isPrivateStorageAvailable()) return null;
  return getPrivateDatabase().getFirstSync<Row>(
    `SELECT query, result, expires_at AS expiresAt
     FROM name_matches WHERE uri = ?`,
    uri,
  );
}

/** What an earlier lookup found. Makes no request. */
export function readNameMatch(uri: string): NameMatch | null {
  const row = cached(uri);
  return row?.result ? (JSON.parse(row.result) as NameMatch) : null;
}

/**
 * The published names for a parsed pair, or null when MusicBrainz has none.
 * Sends nothing without the user's consent. Throws when it cannot be reached.
 */
export async function lookUpName(
  uri: string,
  artist: string,
  title: string,
): Promise<NameMatch | null> {
  // The number changes when matching does, so old answers are asked again.
  const query = JSON.stringify([2, artist, title]);
  const row = cached(uri);
  // Answers saved before albums were picked are asked again.
  const current = !row?.result || row.result.includes('"releaseGroupMbid"');
  if (
    current &&
    row?.query === query &&
    (row.result || row.expiresAt > Date.now())
  ) {
    return row.result ? (JSON.parse(row.result) as NameMatch) : null;
  }
  if (!getPreferences().musicBrainzLookup) return null;
  const match = await find(artist, title);
  if (isPrivateStorageAvailable()) {
    getPrivateDatabase().runSync(
      `INSERT OR REPLACE INTO name_matches (uri, query, result, expires_at)
       VALUES (?, ?, ?, ?)`,
      uri,
      query,
      match ? JSON.stringify(match) : null,
      Date.now() + MISS_TTL_MS,
    );
  }
  return match;
}

/** Covers already fetched, so opening the screen again downloads nothing. */
const covers = new Map<string, string>();

/**
 * The front cover of a release group, saved on the phone. Empty when the
 * archive has none, null when it cannot be fetched now.
 */
export async function downloadCover(
  releaseGroupMbid: string,
): Promise<string | null> {
  if (!getPreferences().musicBrainzLookup) return null;
  const saved = covers.get(releaseGroupMbid);
  // A scan can prune a cover no song uses yet.
  if (saved !== undefined && (saved === '' || new File(saved).exists)) {
    return saved;
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30_000);
  try {
    const response = await fetch(
      `https://coverartarchive.org/release-group/${encodeURIComponent(releaseGroupMbid)}/front-500`,
      { headers: { 'User-Agent': USER_AGENT }, signal: abort.signal },
    );
    if (response.status !== 404 && !response.ok) return null;
    const uri =
      response.status === 404
        ? ''
        : await storeArtwork({
            format: response.headers.get('content-type') ?? 'image/jpeg',
            data: new Uint8Array(await response.arrayBuffer()),
          });
    if (uri !== null) covers.set(releaseGroupMbid, uri);
    return uri;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
