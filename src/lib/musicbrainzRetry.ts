/** MusicBrainz turns requests away under load, so a busy answer is retried. */
const WAITS_MS = [2000, 4000, 8000];

export type Sleep = (ms: number) => Promise<void>;

export const sleepFor: Sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

/**
 * How long to wait after busy answer number `attempt` (from 0), never sooner
 * than the server asks. Null when it is time to give up.
 */
export function busyDelay(response: Response, attempt: number): number | null {
  const wait = WAITS_MS[attempt];
  if (wait === undefined) return null;
  const asked = Number(response.headers.get('retry-after')) * 1000;
  return Math.max(wait, asked || 0);
}
