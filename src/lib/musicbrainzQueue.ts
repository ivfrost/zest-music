/** MusicBrainz allows one request per second; this leaves a little margin. */
const REQUEST_GAP_MS = 1100;

export type RequestQueue = () => Promise<void>;

/** Resolves when the caller may send its request. */
export function createRequestQueue(
  now: () => number,
  sleep: (ms: number) => Promise<void>,
): RequestQueue {
  let nextAllowedAt = 0;
  return async () => {
    const wait = nextAllowedAt - now();
    nextAllowedAt = Math.max(now(), nextAllowedAt) + REQUEST_GAP_MS;
    if (wait > 0) await sleep(wait);
  };
}

/** Shared by every feature that calls MusicBrainz. */
export const musicBrainzQueue = createRequestQueue(
  () => Date.now(),
  ms => new Promise(resolve => setTimeout(resolve, ms)),
);
