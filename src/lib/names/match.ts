import type { FetchLike } from '@/lib/listenbrainz/api';
import type { RequestQueue } from '@/lib/musicbrainzQueue';
import { type Sleep, busyDelay, sleepFor } from '@/lib/musicbrainzRetry';
import { foldForSearch } from '@/lib/search';

import { sameAcrossScripts } from './romanize';

const API = 'https://musicbrainz.org/ws/2';
const TIMEOUT_MS = 15_000;
const MIN_SCORE = 90;

/** A recording MusicBrainz knows under the names read from a file. */
export type NameMatch = {
  artist: string;
  artistMbid: string | null;
  title: string;
  album: string | null;
  albumType: string | null;
  releaseGroupMbid: string | null;
  firstReleased: string | null;
};

type Release = {
  title?: string;
  status?: string;
  date?: string;
  'release-group'?: {
    id?: string;
    'primary-type'?: string;
    'secondary-types'?: string[];
  };
};

/** Best first. Anything else, and any compilation or live set, names no album. */
const ALBUM_TYPES = ['Album', 'EP', 'Single'];

function pickRelease(releases: Release[]) {
  const rank = (release: Release) =>
    ALBUM_TYPES.indexOf(release['release-group']?.['primary-type'] ?? '');
  const [best] = releases
    .filter(
      release =>
        release.title &&
        release['release-group']?.id &&
        rank(release) >= 0 &&
        !release['release-group']['secondary-types']?.length &&
        (release.status ?? 'Official') === 'Official',
    )
    .sort(
      (a, b) =>
        rank(a) - rank(b) || (a.date || '9999').localeCompare(b.date || '9999'),
    );
  return {
    album: best?.title ?? null,
    albumType: best?.['release-group']?.['primary-type'] ?? null,
    releaseGroupMbid: best?.['release-group']?.id ?? null,
  };
}

type Recording = {
  title: string;
  score: number;
  'first-release-date'?: string;
  releases?: Release[];
  'artist-credit'?: {
    name: string;
    joinphrase?: string;
    artist: { id: string; name: string };
  }[];
};

const quoted = (text: string) =>
  `"${text.replace(/_/g, ' ').replace(/["\\]/g, '\\$&')}"`;

const withoutThe = (name: string) => name.replace(/^the\s+/i, '');

/** Ignores case, accents and punctuation, which file names often lose. */
const same = (a: string, b: string) => {
  const folded = foldForSearch(a.replace(/_/g, ''));
  return (
    (folded !== '' && folded === foldForSearch(b.replace(/_/g, ''))) ||
    sameAcrossScripts(a, b)
  );
};

/** "Song (feat. X) (Live)" is searched as "Song"; the rest is put back. */
function splitSuffix(title: string): [string, string] {
  const match = /^(.*?\S)((?:\s*\([^()]*\))+)$/.exec(title);
  return match ? [match[1], match[2]] : [title, ''];
}

function read(recording: Recording, artist: string, title: string) {
  if (recording.score < MIN_SCORE || !same(recording.title, title)) return null;
  const credits = recording['artist-credit'] ?? [];
  const joined = credits
    .map(credit => credit.name + (credit.joinphrase ?? ''))
    .join('');
  const first = credits[0];
  const named = (name: string) => same(withoutThe(name), withoutThe(artist));
  const whole = named(joined);
  const alone = first && (named(first.name) || named(first.artist.name));
  if (!whole && !alone) return null;
  const single = credits.length === 1 || !whole;
  return {
    artist: single ? first.name : joined,
    artistMbid: single ? first.artist.id : null,
    // Across alphabets, the file's spelling is the one the user knows.
    title: sameAcrossScripts(title, recording.title) ? title : recording.title,
    firstReleased: recording['first-release-date'] || null,
  };
}

/**
 * Asks MusicBrainz about one parsed name, then about the reverse order. Null
 * when it knows neither. Throws when it cannot be reached.
 */
export function createNameFinder(deps: {
  fetch: FetchLike;
  userAgent: string;
  queue: RequestQueue;
  sleep?: Sleep;
}) {
  const sleep = deps.sleep ?? sleepFor;

  /** `byArtist` lists the artist's songs, to find a title in another script. */
  async function search(
    artist: string,
    title: string,
    byArtist = false,
    attempt = 0,
  ): Promise<NameMatch | null> {
    const [plain, suffix] = splitSuffix(title);
    await deps.queue();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const terms = byArtist
        ? `artist:${quoted(artist)}`
        : `recording:${quoted(plain)} AND artist:${quoted(artist)}`;
      const response = await deps.fetch(
        `${API}/recording?query=${encodeURIComponent(terms)}&limit=${byArtist ? 100 : 25}&fmt=json`,
        { headers: { 'User-Agent': deps.userAgent }, signal: abort.signal },
      );
      const busy =
        response.status === 503 ? busyDelay(response, attempt) : null;
      if (busy !== null) {
        await sleep(busy);
        return search(artist, title, byArtist, attempt + 1);
      }
      // The message holds no request details: nothing here may be logged.
      if (!response.ok) throw new Error(`MusicBrainz ${response.status}`);
      const body = (await response.json()) as { recordings?: Recording[] };
      // One song is often several recordings; the album may be on any.
      const hits = (body.recordings ?? []).flatMap(recording => {
        const match = read(recording, artist, plain);
        return match ? [{ match, releases: recording.releases ?? [] }] : [];
      });
      if (!hits.length) return null;
      const [{ match }] = hits;
      const own = hits.filter(hit => hit.match.artist === match.artist);
      return {
        ...match,
        ...pickRelease(own.flatMap(hit => hit.releases)),
        title: match.title + suffix,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return async (artist: string, title: string): Promise<NameMatch | null> =>
    (await search(artist, title)) ??
    (await search(title, artist)) ??
    (await search(artist, title, true));
}
