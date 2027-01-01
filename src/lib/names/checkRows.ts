import { type Sleep, sleepFor } from '@/lib/musicbrainzRetry';

/** After this many failures in a row the service is taken to be down. */
const GIVE_UP_AFTER = 3;
/** The pause after a failure, doubled for each further one in a row. */
const PAUSE_MS = 5000;

/**
 * Checks rows strictly one after another. One failure does not end the run.
 * Returns how many checks failed.
 */
export async function checkRows<Row>(
  rows: Row[],
  check: (row: Row) => Promise<void>,
  cancelled: () => boolean,
  sleep: Sleep = sleepFor,
): Promise<number> {
  let failed = 0;
  let inARow = 0;
  for (const row of rows) {
    if (inARow > 0 && inARow < GIVE_UP_AFTER && !cancelled()) {
      await sleep(PAUSE_MS * 2 ** (inARow - 1));
    }
    if (cancelled() || inARow === GIVE_UP_AFTER) break;
    try {
      await check(row);
      inARow = 0;
    } catch (error) {
      // Holds a status or an exception name, never the names sent.
      console.warn('[Names] Lookup failed:', String(error));
      failed += 1;
      inARow += 1;
    }
  }
  return failed;
}
