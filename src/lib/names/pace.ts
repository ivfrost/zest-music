const STEP_MS = 2 * 60_000;
const IDLE_MS = 30 * 60_000;
/** This many failures in a row and the service is left alone. */
const GIVE_UP_AFTER = 3;
const REMIND_EVERY_MS = 7 * 24 * 60 * 60_000;

/** When the background lookup tries again. Null: not again this session. */
export function nextWait(failures: number, hasWork: boolean): number | null {
  if (failures >= GIVE_UP_AFTER) return null;
  if (failures > 0) return STEP_MS * 2 ** failures;
  return hasWork ? STEP_MS : IDLE_MS;
}

/** Whether enough time passed to suggest a review again. */
export function shouldRemind(now: number, lastReminded: number | null) {
  return lastReminded === null || now - lastReminded >= REMIND_EVERY_MS;
}
