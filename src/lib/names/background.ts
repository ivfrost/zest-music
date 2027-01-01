import type { LibraryDatabase } from '@/db/library';

import { inputOf, readCheck, settle } from './checks';
import { completeName, needsDetails, readNames } from './library';

/** Songs that failed, so one of them cannot hold up the rest. */
const failed = new Set<string>();

/**
 * Looks up one waiting song. Nothing is applied for the user, except the album
 * and cover of a name they already accepted.
 */
export async function lookUpNext(
  db: LibraryDatabase,
): Promise<{ worked: boolean; changed: boolean }> {
  const { suggestions, accepted } = await readNames(db);
  const waiting = [
    ...suggestions
      .filter(row => !readCheck(row.uri, inputOf(row, false)))
      .map(row => ({
        uri: row.uri,
        run: async () => {
          await settle(row.uri, row, false);
          return false;
        },
      })),
    ...accepted.filter(needsDetails).map(row => ({
      uri: row.uri,
      run: () => completeName(db, row),
    })),
  ];
  let next = waiting.find(item => !failed.has(item.uri));
  if (!next) {
    failed.clear();
    next = waiting[0];
  }
  if (!next) return { worked: false, changed: false };
  try {
    return { worked: true, changed: await next.run() };
  } catch (error) {
    failed.add(next.uri);
    throw error;
  }
}
