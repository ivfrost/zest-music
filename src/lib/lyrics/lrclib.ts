/** The only lyrics code that touches the network. It only reads. */
import { USER_AGENT } from '@/lib/http';
import { foldLyric } from './match';

export type TrackQuery = {
  uri: string;
  title: string;
  artist: string;
  album: string | null;
  durationSeconds: number;
};

export type DownloadKind = 'synced' | 'plain' | 'instrumental' | 'missing';

export type Answer =
  | { type: 'result'; kind: DownloadKind; raw: string | null }
  | { type: 'limited'; retryAfterMs: number }
  | { type: 'server'; retryAfterMs: number | null }
  | { type: 'network' };

const ENDPOINT = 'https://lrclib.net/api/get';
const DURATION_TOLERANCE_S = 2;
/** Used when a 429 does not say how long to wait. */
const DEFAULT_LIMIT_WAIT_MS = 60_000;

const MISSING: Answer = { type: 'result', kind: 'missing', raw: null };

/** Songs LRCLIB cannot be asked about are never sent. */
export function isSendable(query: TrackQuery): boolean {
  return (
    query.title.trim() !== '' &&
    query.artist.trim() !== '' &&
    query.artist !== 'Unknown Artist' &&
    query.durationSeconds >= 1 &&
    query.durationSeconds <= 3600
  );
}

/** Changes when the tags do, so an old answer is not reused. */
export function queryKey(query: TrackQuery): string {
  return JSON.stringify([
    query.title,
    query.artist,
    query.album,
    Math.round(query.durationSeconds),
  ]);
}

/** Null when the header is absent or not a number of seconds. */
function retryAfterMs(response: Response): number | null {
  const header = response.headers.get('Retry-After');
  const seconds = header === null ? Number.NaN : Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

function sameName(a: string, b: unknown): boolean {
  if (typeof b !== 'string') return false;
  const fold = (value: string) => foldLyric(value) || value.trim();
  return fold(a) === fold(b);
}

function accept(query: TrackQuery, body: Record<string, unknown>): Answer {
  const { trackName, artistName, duration } = body;
  if (
    !sameName(query.title, trackName) ||
    !sameName(query.artist, artistName) ||
    typeof duration !== 'number' ||
    Math.abs(duration - query.durationSeconds) > DURATION_TOLERANCE_S
  ) {
    return MISSING;
  }
  if (body.instrumental === true) {
    return { type: 'result', kind: 'instrumental', raw: null };
  }
  for (const [kind, raw] of [
    ['synced', body.syncedLyrics],
    ['plain', body.plainLyrics],
  ] as const) {
    if (typeof raw === 'string' && raw.trim()) {
      return { type: 'result', kind, raw };
    }
  }
  return MISSING;
}

export async function requestLyrics(
  query: TrackQuery,
  fetcher: typeof fetch,
  signal: AbortSignal,
): Promise<Answer> {
  const params = new URLSearchParams({
    track_name: query.title,
    artist_name: query.artist,
    ...(query.album ? { album_name: query.album } : {}),
    duration: String(Math.round(query.durationSeconds)),
  });

  let response: Response;
  try {
    response = await fetcher(`${ENDPOINT}?${params}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal,
    });
  } catch {
    return { type: 'network' };
  }

  if (response.status === 404 || response.status === 400) return MISSING;
  const wait = retryAfterMs(response);
  if (response.status === 429) {
    return { type: 'limited', retryAfterMs: wait ?? DEFAULT_LIMIT_WAIT_MS };
  }
  // A busy server that says when to come back is a limit, not an error.
  if (response.status === 503 && wait !== null) {
    return { type: 'limited', retryAfterMs: wait };
  }
  if (!response.ok) return { type: 'server', retryAfterMs: wait };
  try {
    return accept(query, (await response.json()) as Record<string, unknown>);
  } catch {
    return { type: 'server', retryAfterMs: null };
  }
}
