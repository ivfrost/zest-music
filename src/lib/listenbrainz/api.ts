/** The only ListenBrainz code that touches the network. */
export const LISTENBRAINZ_API = 'https://api.listenbrainz.org';

/** ListenBrainz asks clients never to exceed one request per second. */
const MIN_REQUEST_GAP_MS = 1100;
/** React Native sets no timeout, so a stalled request would block the queue. */
export const REQUEST_TIMEOUT_MS = 60_000;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type ApiDeps = {
  fetch: FetchLike;
  userAgent: string;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export type ApiResult = {
  /** 0 when the request never reached the server. */
  status: number;
  body: unknown;
  retryAfterMs: number | null;
};

export type ApiRequest = {
  path: string;
  token: string;
  body?: unknown;
  signal?: AbortSignal;
};

export function createApi(deps: ApiDeps) {
  let nextAllowedAt = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let inFlight: { controller: AbortController; startedAt: number } | null =
    null;

  async function send(request: ApiRequest): Promise<ApiResult> {
    const wait = nextAllowedAt - deps.now();
    if (wait > 0) await deps.sleep(wait);
    // Checked after the wait: pause or disconnect may have happened meanwhile.
    if (request.signal?.aborted) {
      return { status: 0, body: null, retryAfterMs: null };
    }

    nextAllowedAt = deps.now() + MIN_REQUEST_GAP_MS;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    request.signal?.addEventListener('abort', cancel);
    const timer = setTimeout(cancel, REQUEST_TIMEOUT_MS);
    inFlight = { controller, startedAt: deps.now() };
    try {
      const response = await deps.fetch(`${LISTENBRAINZ_API}${request.path}`, {
        method: request.body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Token ${request.token}`,
          'User-Agent': deps.userAgent,
          Accept: 'application/json',
          ...(request.body === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
        },
        body:
          request.body === undefined ? undefined : JSON.stringify(request.body),
        signal: controller.signal,
      });

      const resetIn = Number(response.headers.get('X-RateLimit-Reset-In'));
      const resetMs = Number.isFinite(resetIn) ? resetIn * 1000 : 0;
      if (response.headers.get('X-RateLimit-Remaining') === '0') {
        nextAllowedAt = Math.max(nextAllowedAt, deps.now() + resetMs);
      }

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        // Empty or non-JSON bodies are fine; the status decides.
      }
      return {
        status: response.status,
        body,
        retryAfterMs: response.status === 429 ? resetMs || 10_000 : null,
      };
    } catch {
      return { status: 0, body: null, retryAfterMs: null };
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', cancel);
      inFlight = null;
    }
  }

  /** Requests run one after another so the rate limit holds. */
  function request(input: ApiRequest): Promise<ApiResult> {
    const result = chain.then(() => send(input));
    chain = result.catch(() => {});
    return result;
  }

  /**
   * Timers pause while the app is in the background, so a new sync also checks
   * the age of the request in flight.
   */
  request.abortStale = (): boolean => {
    if (!inFlight || deps.now() - inFlight.startedAt < REQUEST_TIMEOUT_MS) {
      return false;
    }
    inFlight.controller.abort();
    return true;
  };

  return request;
}
