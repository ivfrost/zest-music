import type { FetchLike } from '@/lib/listenbrainz/api';
import type { RequestQueue } from '@/lib/musicbrainzQueue';
import { type Sleep, busyDelay, sleepFor } from '@/lib/musicbrainzRetry';
import { foldForSearch } from '@/lib/search';

import {
  type MbRelease,
  type TrackPosition,
  hasTracks,
  pickEnglishAlbum,
  pickEnglishTitle,
} from './match';
import type { TitleStore } from './store';

const API = 'https://musicbrainz.org/ws/2';
const MISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 15_000;
/** Recording lists are large, so MusicBrainz returns a group in pages. */
const MAX_PAGES = 20;
const MAX_SEARCH_HITS = 5;
const MIN_SEARCH_SCORE = 90;

export type TitleQuery = {
  key: string;
  releaseMbid: string | null;
  artist: string;
  album: string;
  discNumber: number | null;
  trackNumber: number | null;
  durationSeconds: number | null;
  /** This disc's tracks in the library, to check a search hit. */
  albumTracks: { trackNumber: number | null; durationSeconds: number | null }[];
};

export type TitleResult =
  | { status: 'found'; title: string }
  | { status: 'none' | 'failed' | 'needs-consent' };

export type TitleDeps = {
  fetch: FetchLike;
  userAgent: string;
  now: () => number;
  queue: RequestQueue;
  sleep?: Sleep;
  hasConsent: () => boolean;
  store: Pick<TitleStore, 'get' | 'put'> | null;
};

type SearchHit = {
  id: string;
  title: string;
  score: number;
  'artist-credit'?: { name: string }[];
  media?: { 'track-count': number }[];
};

const quoted = (text: string) => `"${text.replace(/["\\]/g, '\\$&')}"`;

/** Makes requests only when the returned function is called, which a tap does. */
export function createTitleFinder(deps: TitleDeps) {
  /** Null means the thing does not exist. Other failures throw. */
  async function get<T>(path: string, attempt = 0): Promise<T | null> {
    await deps.queue();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const response = await deps.fetch(`${API}/${path}&fmt=json`, {
        headers: { 'User-Agent': deps.userAgent },
        signal: abort.signal,
      });
      if (response.status === 404) return null;
      const busy =
        response.status === 503 ? busyDelay(response, attempt) : null;
      if (busy !== null) {
        await (deps.sleep ?? sleepFor)(busy);
        return get<T>(path, attempt + 1);
      }
      // The message holds no request details: nothing here may be logged.
      if (!response.ok) throw new Error(`MusicBrainz ${response.status}`);
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Releases matching by artist, album and track count, best first. */
  async function searchReleases(query: TitleQuery): Promise<string[]> {
    if (!query.artist || !query.album) return [];
    const terms = `artist:${quoted(query.artist)} AND release:${quoted(query.album)}`;
    const found = await get<{ releases: SearchHit[] }>(
      `release?query=${encodeURIComponent(terms)}&limit=25`,
    );
    const artist = foldForSearch(query.artist);
    const album = foldForSearch(query.album);
    const hits = found?.releases.filter(
      release =>
        release.score >= MIN_SEARCH_SCORE &&
        foldForSearch(release.title) === album &&
        release['artist-credit']?.some(
          credit => foldForSearch(credit.name) === artist,
        ) &&
        release.media?.[(query.discNumber ?? 1) - 1]?.['track-count'] ===
          query.albumTracks.length,
    );
    return hits?.slice(0, MAX_SEARCH_HITS).map(release => release.id) ?? [];
  }

  // The title and the album of one song ask at the same moment.
  const groups = new Map<string, ReturnType<typeof fetchReleaseGroup>>();
  function releaseGroup(releaseId: string) {
    let group = groups.get(releaseId);
    if (!group) {
      group = fetchReleaseGroup(releaseId).finally(() =>
        groups.delete(releaseId),
      );
      groups.set(releaseId, group);
    }
    return group;
  }

  /** The tagged release's id as MusicBrainz knows it, and its whole group. */
  async function fetchReleaseGroup(releaseId: string) {
    const source = await get<{ id: string; 'release-group'?: { id: string } }>(
      `release/${encodeURIComponent(releaseId)}?inc=release-groups`,
    );
    const group = source?.['release-group']?.id;
    if (!source || !group) return null;

    const releases: MbRelease[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const found = await get<{
        releases: MbRelease[];
        'release-count': number;
      }>(
        `release?release-group=${encodeURIComponent(group)}&inc=recordings+release-rels&limit=100&offset=${releases.length}`,
      );
      if (!found?.releases.length) break;
      releases.push(...found.releases);
      // `source.id` rather than the tag: merged releases are redirected.
      if (releases.length >= found['release-count']) {
        return { sourceId: source.id, releases };
      }
    }
    // A partial group could miss the title or hide a disagreement.
    throw new Error('MusicBrainz group incomplete');
  }

  async function lookUp(
    query: TitleQuery,
    at: TrackPosition,
    pick = pickEnglishTitle,
  ): Promise<string | null> {
    if (query.releaseMbid) {
      const group = await releaseGroup(query.releaseMbid);
      return group ? pick(group.releases, group.sourceId, at) : null;
    }
    // Without an ID, every library track must match the release found.
    const library = query.albumTracks.flatMap(track =>
      track.trackNumber && track.durationSeconds
        ? [
            {
              discNumber: at.discNumber,
              trackNumber: track.trackNumber,
              durationSeconds: track.durationSeconds,
            },
          ]
        : [],
    );
    for (const hit of await searchReleases(query)) {
      const group = await releaseGroup(hit);
      const source = group?.releases.find(r => r.id === group.sourceId);
      if (!group || !source || !hasTracks(source, library)) continue;
      return pick(group.releases, group.sourceId, at);
    }
    return null;
  }

  async function find(query: TitleQuery): Promise<TitleResult> {
    const { trackNumber, durationSeconds } = query;
    try {
      const cached = deps.store?.get(query.key, deps.now());
      if (cached) {
        return cached.title
          ? { status: 'found', title: cached.title }
          : { status: 'none' };
      }
      // Nothing to match on, so nothing is sent or remembered.
      if (!trackNumber || !durationSeconds) return { status: 'none' };
      if (!deps.hasConsent()) return { status: 'needs-consent' };
      const title = await lookUp(query, {
        discNumber: query.discNumber ?? 1,
        trackNumber,
        durationSeconds,
      });
      deps.store?.put(query.key, title, deps.now() + MISS_TTL_MS);
      return title ? { status: 'found', title } : { status: 'none' };
    } catch {
      // Offline, busy or incomplete: ask again next time.
      return { status: 'failed' };
    }
  }

  /** The album's English title, stored under `key`. */
  async function album(query: TitleQuery, key: string): Promise<string | null> {
    const { trackNumber, durationSeconds } = query;
    try {
      const cached = deps.store?.get(key, deps.now());
      if (cached) return cached.title;
      if (!trackNumber || !durationSeconds || !deps.hasConsent()) return null;
      const title = await lookUp(
        query,
        {
          discNumber: query.discNumber ?? 1,
          trackNumber,
          durationSeconds,
        },
        pickEnglishAlbum,
      );
      deps.store?.put(key, title, deps.now() + MISS_TTL_MS);
      return title;
    } catch {
      return null;
    }
  }

  return Object.assign(find, { album });
}
