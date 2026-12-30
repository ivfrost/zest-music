import { type LibraryDatabase, clearLegacyListeningStats } from '@/db/library';
import {
  finalizeInterruptedPlayLogs,
  getPrivateDatabase,
  isPrivateStorageAvailable,
} from '@/db/privateDb';
import { repairLibraryKeys, repairListeningStats } from '@/lib/identityRepair';

/**
 * Opens the private database and clears stale in-progress sessions (app was
 * killed; not a skip). If the backup-excluded storage directory is unavailable,
 * nothing is migrated, cleared, or zeroed. Legacy playback-start counters are
 * discarded rather than recovered.
 */
export async function initializeListeningData(
  db: LibraryDatabase,
): Promise<boolean> {
  if (!isPrivateStorageAvailable()) return false;

  getPrivateDatabase();
  finalizeInterruptedPlayLogs(Date.now());
  await clearLegacyListeningStats(db);
  repairLibraryKeys(db.$client);
  repairListeningStats(db.$client, getPrivateDatabase(), Date.now());
  return true;
}
