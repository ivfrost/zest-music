import { normalizeIdentityText } from '@/lib/trackIdentity';

export const SUBMISSION_CLIENT = 'Zest Music';
const MAX_FIELD_LENGTH = 500;

/** What a listen or a favorite is built from. Never includes a file path. */
export type TrackInfo = {
  artist: string;
  title: string;
  release: string | null;
  recordingMbid: string | null;
};

export type ListenInfo = TrackInfo & {
  startedAtMs: number;
  durationSeconds: number | null;
  releaseMbid: string | null;
  artistMbids: readonly string[];
};

export type Listen = {
  listened_at: number;
  track_metadata: {
    artist_name: string;
    track_name: string;
    release_name?: string;
    additional_info: Record<string, unknown>;
  };
};

const clip = (value: string) => value.slice(0, MAX_FIELD_LENGTH);

/** Untagged placeholders would only pollute a public profile, so skip them. */
export function isSubmittable(track: {
  artist: string;
  title: string;
}): boolean {
  const artist = normalizeIdentityText(track.artist);
  const title = normalizeIdentityText(track.title);
  return (
    artist !== '' &&
    artist !== 'unknown artist' &&
    title !== '' &&
    title !== 'unknown track'
  );
}

/** Not NUL: the phone's SQLite cuts text off there when reading it back. */
const KEY_SEPARATOR = '\u001f';

export function trackKey(artist: string, title: string): string {
  return `${normalizeIdentityText(artist)}${KEY_SEPARATOR}${normalizeIdentityText(title)}`;
}

export function favoriteKey(track: TrackInfo): string {
  return `${trackKey(track.artist, track.title)}${KEY_SEPARATOR}${normalizeIdentityText(track.release)}`;
}

export function buildListen(info: ListenInfo, clientVersion: string): Listen {
  const additional: Record<string, unknown> = {
    submission_client: SUBMISSION_CLIENT,
    submission_client_version: clientVersion,
  };
  if (info.durationSeconds && info.durationSeconds > 0) {
    additional.duration = Math.round(info.durationSeconds);
  }
  if (info.recordingMbid) additional.recording_mbid = info.recordingMbid;
  if (info.releaseMbid) additional.release_mbid = info.releaseMbid;
  if (info.artistMbids.length > 0) {
    additional.artist_mbids = [...info.artistMbids];
  }

  return {
    listened_at: Math.floor(info.startedAtMs / 1000),
    track_metadata: {
      artist_name: clip(info.artist),
      track_name: clip(info.title),
      ...(info.release ? { release_name: clip(info.release) } : {}),
      additional_info: additional,
    },
  };
}
