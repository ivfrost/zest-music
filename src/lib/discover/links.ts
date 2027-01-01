import type { FetchLike } from '@/lib/listenbrainz/api';
import type { Recommendation } from '@/lib/listenbrainz/store';
import { type RequestQueue, createRequestQueue } from '@/lib/musicbrainzQueue';
import { busyDelay } from '@/lib/musicbrainzRetry';

const MUSICBRAINZ = 'https://musicbrainz.org';
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;

export type StoreLink = { label: string; url: string };

export type LinkDeps = {
  fetch: FetchLike;
  userAgent: string;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** The queue shared with other MusicBrainz callers. */
  queue?: RequestQueue;
  cache: {
    getLinks(key: string, now: number): string[] | null;
    putLinks(key: string, urls: string[], expiresAt: number): void;
  };
};

export function storeUrls(body: unknown): string[] {
  const relations = (body as { relations?: unknown } | null)?.relations;
  if (!Array.isArray(relations)) return [];
  const urls: string[] = [];
  for (const relation of relations) {
    const type = String(relation?.type ?? '');
    const url = relation?.url?.resource;
    if (typeof url !== 'string' || !url.startsWith('https://')) continue;
    if (/purchase|download|bandcamp/i.test(type) && !urls.includes(url)) {
      urls.push(url);
    }
  }
  return urls;
}

function domain(url: string): string {
  return url.split('/')[2]?.replace(/^www\./, '') ?? url;
}

/** Makes requests only when find() is called, which only a tap does. */
export function createLinkFinder(deps: LinkDeps) {
  const queue = deps.queue ?? createRequestQueue(deps.now, deps.sleep);

  const lookup = async (
    entity: 'release' | 'artist',
    mbid: string,
  ): Promise<string[] | null> => {
    const cacheKey = `${entity}:${mbid}`;
    const cached = deps.cache.getLinks(cacheKey, deps.now());
    if (cached) return cached;

    try {
      let response: Response;
      for (let attempt = 0; ; attempt += 1) {
        await queue();
        response = await deps.fetch(
          `${MUSICBRAINZ}/ws/2/${entity}/${encodeURIComponent(mbid)}?inc=url-rels&fmt=json`,
          { headers: { 'User-Agent': deps.userAgent } },
        );
        const busy =
          response.status === 503 ? busyDelay(response, attempt) : null;
        if (busy === null) break;
        await deps.sleep(busy);
      }
      if (!response.ok) return null;
      const urls = storeUrls(await response.json());
      // Empty results are cached too; failures are not.
      deps.cache.putLinks(cacheKey, urls, deps.now() + CACHE_MS);
      return urls;
    } catch {
      return null;
    }
  };

  return async function find(
    item: Recommendation,
  ): Promise<{ links: StoreLink[]; failed: boolean }> {
    const release = item.releaseMbid
      ? await lookup('release', item.releaseMbid)
      : [];
    const artist =
      release?.length || !item.artistMbid
        ? []
        : await lookup('artist', item.artistMbid);
    const urls = release?.length ? release : (artist ?? []);
    const query = `${item.artist} ${item.release ?? item.title}`;
    return {
      failed: release === null || artist === null,
      links: [
        ...urls.map(url => ({ label: domain(url), url })),
        {
          label: 'Search Bandcamp',
          url: `https://bandcamp.com/search?q=${encodeURIComponent(query)}`,
        },
        {
          label: 'MusicBrainz page',
          url: item.releaseMbid
            ? `${MUSICBRAINZ}/release/${item.releaseMbid}`
            : `${MUSICBRAINZ}/recording/${item.recordingMbid}`,
        },
      ],
    };
  };
}
