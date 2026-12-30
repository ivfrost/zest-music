import type { Answer, TrackQuery } from './lrclib';

export type DownloadState = {
  status: 'idle' | 'running' | 'offline' | 'waiting' | 'failed';
  done: number;
  total: number;
};

export type Result = Extract<Answer, { type: 'result' }>;

export type DownloaderDeps = {
  enabled(): boolean;
  pending(): Promise<TrackQuery[]>;
  request(query: TrackQuery, signal: AbortSignal): Promise<Answer>;
  save(query: TrackQuery, result: Result): Promise<void>;
  online(): Promise<boolean>;
  /** Both of these also return when the signal aborts. */
  waitForOnline(signal: AbortSignal): Promise<void>;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  now(): number;
  random(): number;
};

const GAP_MS = 1000;
const GAP_JITTER_MS = 200;
/** Extra share of a wait, so that many phones do not retry together. */
const JITTER = 0.3;
const BACKOFF_MS = 5000;
const MAX_BACKOFF_MS = 5 * 60_000;
const MAX_SERVER_ERRORS = 5;

/** Asks LRCLIB about one song at a time. */
export function createDownloader(deps: DownloaderDeps) {
  let controller: AbortController | null = null;
  let previous: Promise<void> = Promise.resolve();
  let failed = false;
  let lastStart = Number.NEGATIVE_INFINITY;
  let serverErrors = 0;
  /** Refusals in a row. */
  let limits = 0;
  /** No request before this time, also after a stop and a new start. */
  let notBefore = Number.NEGATIVE_INFINITY;
  let state: DownloadState = { status: 'idle', done: 0, total: 0 };
  const listeners = new Set<() => void>();

  const set = (next: Partial<DownloadState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const jittered = (ms: number) => ms * (1 + deps.random() * JITTER);
  const backoff = (failures: number) =>
    Math.min(BACKOFF_MS * 2 ** (failures - 1), MAX_BACKOFF_MS);

  function hold(ms: number) {
    notBefore = deps.now() + jittered(ms);
  }

  async function run(signal: AbortSignal): Promise<void> {
    const over = () => signal.aborted || !deps.enabled();
    if (over()) return;
    const asked = new Set<string>();
    let networkErrors = 0;
    let queue = await deps.pending();
    set({ status: 'running', done: 0, total: queue.length });

    while (queue.length > 0 && !over()) {
      const online = await deps.online();
      if (over()) return;
      if (!online) {
        set({ status: 'offline' });
        await deps.waitForOnline(signal);
        continue;
      }
      const paced = lastStart + GAP_MS + deps.random() * GAP_JITTER_MS;
      const wait = Math.max(paced, notBefore) - deps.now();
      if (wait > 0) {
        if (notBefore > paced) set({ status: 'waiting' });
        await deps.sleep(wait, signal);
      }
      if (over()) return;

      const query = queue[0];
      set({ status: 'running' });
      lastStart = deps.now();
      const answer = await deps.request(query, signal);
      if (over()) return;

      if (answer.type === 'result') {
        await deps.save(query, answer);
        serverErrors = 0;
        networkErrors = 0;
        limits = 0;
        asked.add(query.uri);
        queue.shift();
        set({ done: state.done + 1 });
      } else if (answer.type === 'limited') {
        // A server that keeps refusing is asked less and less often.
        limits += 1;
        const slower = limits > 1 ? backoff(limits - 1) : 0;
        hold(Math.max(answer.retryAfterMs, slower));
      } else if (await deps.online()) {
        // One song that keeps failing must not hold up the rest.
        queue.push(...queue.splice(0, 1));
        // Offline failures say nothing about the server, so none is counted.
        let delay: number;
        if (answer.type === 'network') {
          delay = backoff(++networkErrors);
        } else {
          serverErrors += 1;
          if (serverErrors >= MAX_SERVER_ERRORS) {
            failed = true;
            set({ status: 'failed' });
            return;
          }
          delay = answer.retryAfterMs ?? backoff(serverErrors);
        }
        hold(delay);
      }

      if (queue.length === 0) {
        // Songs indexed while this ran.
        queue = (await deps.pending()).filter(next => !asked.has(next.uri));
        set({ total: state.done + queue.length });
      }
    }
  }

  return {
    /** Resolves when the pass ends. Does nothing while one is running. */
    start(): Promise<void> {
      if (failed || (controller && !controller.signal.aborted)) return previous;
      const current = new AbortController();
      controller = current;
      // After a stop, the old pass finishes before the new one begins.
      previous = previous
        .then(() => run(current.signal))
        .catch(error => console.warn('[Lyrics] Download failed:', error))
        .finally(() => {
          if (controller !== current) return;
          controller = null;
          if (!failed) set({ status: 'idle' });
        });
      return previous;
    },
    /** Aborts the request in flight. Resolves when the pass has ended. */
    stop(): Promise<void> {
      controller?.abort();
      controller = null;
      if (!failed) set({ status: 'idle' });
      return previous;
    },
    /** Forgets a stop caused by server errors. */
    reset(): void {
      failed = false;
      serverErrors = 0;
      set({ status: 'idle' });
    },
    state: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
