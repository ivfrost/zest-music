import { foldForSearch } from '@/lib/search';

import { isLatinTitle } from './script';

export type MbRelease = {
  id: string;
  title?: string;
  'text-representation'?: { language?: string | null } | null;
  media?: {
    position: number;
    tracks?: { position: number; title: string; length: number | null }[];
  }[];
  relations?: {
    type: string;
    direction: string;
    release?: { id: string };
  }[];
};

export type TrackPosition = {
  discNumber: number;
  trackNumber: number;
  durationSeconds: number;
};

/** Pressings of one album differ by a few seconds per track. */
const TOLERANCE_MS = 5000;

const close = (a: number | null | undefined, b: number) =>
  a != null && Math.abs(a - b) <= TOLERANCE_MS;

function trackAt(release: MbRelease, at: TrackPosition) {
  return release.media
    ?.find(medium => medium.position === at.discNumber)
    ?.tracks?.find(track => track.position === at.trackNumber);
}

/** True when the release has each of these tracks at the same length. */
export function hasTracks(
  release: MbRelease,
  tracks: readonly TrackPosition[],
): boolean {
  return tracks.every(at =>
    close(trackAt(release, at)?.length, at.durationSeconds * 1000),
  );
}

/** Every track lines up, so a reordered or different edition is refused. */
function sameTracklist(source: MbRelease, other: MbRelease): boolean {
  const a = source.media ?? [];
  const b = other.media ?? [];
  if (a.length !== b.length) return false;
  return a.every((medium, i) => {
    const tracks = medium.tracks ?? [];
    const others = b[i].tracks ?? [];
    return (
      tracks.length === others.length &&
      tracks.every(
        (track, j) =>
          track.length != null && close(others[j].length, track.length),
      )
    );
  });
}

/**
 * The `eng` releases that match the source track for track vote on one Latin
 * string. Null when none qualifies or they disagree with no clear winner.
 */
function vote(
  releases: readonly MbRelease[],
  source: MbRelease,
  read: (release: MbRelease) => string | undefined,
): string | null {
  const found = new Map<
    string,
    { title: string; count: number; linked: boolean }
  >();
  for (const release of releases) {
    if (release['text-representation']?.language !== 'eng') continue;
    const title = read(release);
    if (!title || !isLatinTitle(title)) continue;
    if (!sameTracklist(source, release)) continue;
    const key = foldForSearch(title);
    const entry = found.get(key) ?? { title, count: 0, linked: false };
    entry.count += 1;
    // 'backward' marks this release as a translation of another one.
    entry.linked ||= !!release.relations?.some(
      relation =>
        relation.type === 'transl-tracklisting' &&
        relation.direction === 'backward',
    );
    found.set(key, entry);
  }

  const all = [...found.values()];
  const linked = all.filter(entry => entry.linked);
  const [first, second] = (linked.length ? linked : all).sort(
    (a, b) => b.count - a.count,
  );
  if (!first) return null;
  return !second || first.count >= second.count * 2 ? first.title : null;
}

/** The English title of one track of `sourceId`, from its release group. */
export function pickEnglishTitle(
  releases: readonly MbRelease[],
  sourceId: string,
  at: TrackPosition,
): string | null {
  const source = releases.find(release => release.id === sourceId);
  // Guards against a release tag that belongs to some other music.
  if (!source || !hasTracks(source, [at])) return null;
  return vote(releases, source, release => trackAt(release, at)?.title);
}

/** The English title of the album itself. */
export function pickEnglishAlbum(
  releases: readonly MbRelease[],
  sourceId: string,
  at: TrackPosition,
): string | null {
  const source = releases.find(release => release.id === sourceId);
  if (!source || !hasTracks(source, [at])) return null;
  return vote(releases, source, release => release.title);
}
