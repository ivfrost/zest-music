import { getPrivateDatabase, isPrivateStorageAvailable } from '@/db/privateDb';
import { File } from 'expo-file-system';

import { type Confirmed, confirmNames } from './confirm';
import { downloadCover, lookUpName } from './service';

/** A song MusicBrainz did not know may be added to it later. */
const MISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type Check = { input: string; result: Confirmed; expiresAt: number };
type Names = { artist: string; title: string };

export const inputOf = (names: Names, edited: boolean) =>
  JSON.stringify([names.artist, names.title, edited]);

let checks: Map<string, Check> | null = null;
const listeners = new Set<() => void>();

function all(): Map<string, Check> {
  if (checks) return checks;
  checks = new Map();
  if (!isPrivateStorageAvailable()) return checks;
  for (const row of getPrivateDatabase().getAllSync<{
    uri: string;
    input: string;
    result: string;
    expiresAt: number;
  }>('SELECT uri, input, result, expires_at AS expiresAt FROM name_checks')) {
    checks.set(row.uri, { ...row, result: JSON.parse(row.result) });
  }
  return checks;
}

/** What is already settled for these names. Makes no request. */
export function readCheck(uri: string, input: string): Confirmed | undefined {
  const check = all().get(uri);
  if (check?.input !== input) return;
  const { result } = check;
  if (!result.found && check.expiresAt < Date.now()) return;
  // A scan can prune a cover that no song uses yet.
  if (result.artworkUri && !new File(result.artworkUri).exists) return;
  return result;
}

/** Covers waiting to be applied, which cleanup must keep. */
export function checkedCovers(): string[] {
  return [...all().values()].flatMap(check =>
    check.result.artworkUri ? [check.result.artworkUri] : [],
  );
}

export function subscribeChecks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Settles one song's names, album and cover, and remembers the answer. Calls
 * run one after another, from the screen and from the background alike.
 */
export function settle(
  uri: string,
  names: Names,
  edited: boolean,
): Promise<Confirmed> {
  const next = queue.then(async () => {
    const input = inputOf(names, edited);
    const saved = readCheck(uri, input);
    if (saved) return saved;
    const result = await confirmNames(
      names,
      edited,
      (artist, title) => lookUpName(uri, artist, title),
      downloadCover,
    );
    const expiresAt = Date.now() + MISS_TTL_MS;
    all().set(uri, { input, result, expiresAt });
    if (isPrivateStorageAvailable()) {
      getPrivateDatabase().runSync(
        `INSERT OR REPLACE INTO name_checks (uri, input, result, expires_at)
         VALUES (?, ?, ?, ?)`,
        uri,
        input,
        JSON.stringify(result),
        expiresAt,
      );
    }
    for (const listener of listeners) listener();
    return result;
  });
  queue = next.catch(() => {});
  return next;
}
