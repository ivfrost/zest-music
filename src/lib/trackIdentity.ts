/**
 * Stable identity used to relink stats and Favorites after a folder is removed
 * and added again. Exact URIs are matched separately; this metadata key is the
 * fallback when the path changed.
 */
export const DURATION_TOLERANCE_SECONDS = 2;

export type TrackIdentityInput = {
  uri?: string | null;
  artists: readonly string[];
  title: string | null;
  album: string | null;
  durationSeconds: number | null;
  trackNumber: number | null;
  discNumber: number | null;
};

export type TrackIdentity = {
  uri: string | null;
  baseKey: string;
  durationSeconds: number | null;
  trackNumber: number | null;
  discNumber: number | null;
};

export function normalizeIdentityText(
  value: string | null | undefined,
): string {
  return (value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTrackNumber(
  value: number | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return Math.trunc(value);
}

/** Disc 1 and a missing disc tag are equivalent. */
export function normalizeDiscNumber(
  value: number | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value) || value <= 1) return null;
  return Math.trunc(value);
}

function normalizeDuration(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

/** Not NUL: expo-sqlite cuts text off there when reading it back. */
export const IDENTITY_SEPARATOR = '\u001f';

/** Metadata half of the identity: normalized artists, title, album, track/disc. */
export function trackBaseKey(
  input: Pick<
    TrackIdentityInput,
    'artists' | 'title' | 'album' | 'trackNumber' | 'discNumber'
  >,
): string {
  const artists = [
    ...new Set(input.artists.map(normalizeIdentityText).filter(Boolean)),
  ]
    .sort()
    .join('/');
  const track = normalizeTrackNumber(input.trackNumber);
  const disc = normalizeDiscNumber(input.discNumber);
  return [
    artists || 'unknown artist',
    normalizeIdentityText(input.title) || 'unknown title',
    normalizeIdentityText(input.album) || 'unknown album',
    track == null ? '' : String(track),
    disc == null ? '' : String(disc),
  ].join(IDENTITY_SEPARATOR);
}

export function buildTrackIdentity(input: TrackIdentityInput): TrackIdentity {
  return {
    uri: input.uri ?? null,
    baseKey: trackBaseKey(input),
    durationSeconds: normalizeDuration(input.durationSeconds),
    trackNumber: normalizeTrackNumber(input.trackNumber),
    discNumber: normalizeDiscNumber(input.discNumber),
  };
}

export function durationsMatch(
  a: number | null | undefined,
  b: number | null | undefined,
  tolerance = DURATION_TOLERANCE_SECONDS,
): boolean {
  const first = normalizeDuration(a);
  const second = normalizeDuration(b);
  if (first == null || second == null) return false;
  return Math.abs(first - second) <= tolerance;
}

/**
 * Exact URI wins. Otherwise metadata must match, including duration within
 * tolerance, track number and disc number.
 */
export function matchesTrackIdentity(
  entry: TrackIdentity,
  candidate: TrackIdentity,
): boolean {
  if (entry.uri && candidate.uri && entry.uri === candidate.uri) return true;
  if (entry.baseKey !== candidate.baseKey) return false;
  if (entry.trackNumber !== candidate.trackNumber) return false;
  if (entry.discNumber !== candidate.discNumber) return false;
  return durationsMatch(entry.durationSeconds, candidate.durationSeconds);
}

/**
 * Restores only when the match is unambiguous: one archive entry matches and
 * exactly one active song has that identity.
 */
export function findUniqueArchiveMatch<T extends TrackIdentity>(
  archiveEntries: readonly T[],
  candidate: TrackIdentity,
  activeCandidates: readonly TrackIdentity[],
): T | null {
  const exact = archiveEntries.filter(
    entry => entry.uri && candidate.uri && entry.uri === candidate.uri,
  );
  if (exact.length > 0) return exact.length === 1 ? exact[0] : null;

  const matches = archiveEntries.filter(entry =>
    matchesTrackIdentity(entry, candidate),
  );
  if (matches.length !== 1) return null;

  const activeMatches = activeCandidates.filter(active =>
    matchesTrackIdentity(matches[0], active),
  );
  if (activeMatches.length !== 1) return null;
  if (activeMatches[0].uri !== candidate.uri) return null;
  return matches[0];
}
