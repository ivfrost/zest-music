import type { FetchLike } from '@/lib/listenbrainz/api';
import type { RequestQueue } from '@/lib/musicbrainzQueue';
import { type Sleep, busyDelay, sleepFor } from '@/lib/musicbrainzRetry';

const TIMEOUT_MS = 15_000;

type Alias = {
  name: string;
  locale?: string | null;
  primary?: boolean | null;
  type?: string | null;
};

/** What MusicBrainz says an artist is called in a language, or null. */
export function createArtistNameFinder(deps: {
  fetch: FetchLike;
  userAgent: string;
  queue: RequestQueue;
  sleep?: Sleep;
}) {
  async function request(artistId: string, attempt = 0): Promise<Response> {
    await deps.queue();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    const response = await deps
      .fetch(
        `https://musicbrainz.org/ws/2/artist/${encodeURIComponent(artistId)}?inc=aliases&fmt=json`,
        { headers: { 'User-Agent': deps.userAgent }, signal: abort.signal },
      )
      .finally(() => clearTimeout(timer));
    const busy = response.status === 503 ? busyDelay(response, attempt) : null;
    if (busy === null) return response;
    await (deps.sleep ?? sleepFor)(busy);
    return request(artistId, attempt + 1);
  }

  return async (artistId: string, language: string): Promise<string | null> => {
    const response = await request(artistId);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`MusicBrainz ${response.status}`);
    const body = (await response.json()) as { aliases?: Alias[] };
    const own = body.aliases?.filter(alias => alias.locale === language) ?? [];
    const best =
      own.find(alias => alias.primary) ??
      own.find(alias => alias.type === 'Artist name');
    return best?.name ?? null;
  };
}
