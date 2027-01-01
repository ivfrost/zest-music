import { parseName } from './filenameTags';
import { titleFromFilename } from './musicMetadata';

/** `download`: the artist tag is only the uploading channel. */
export type ArtistSource = 'tag' | 'download' | null;

type Names = {
  title: string | null;
  artists: string[];
  albumArtists: string[];
};

const YOUTUBE_URL =
  /^https?:\/\/(?:(?:www\.|m\.|music\.)?youtube\.com\/watch\?|youtu\.be\/)\S+$/i;

/** The site of a download. Only a tag that is nothing but its URL counts. */
export function videoSite(urls: readonly string[]): string | null {
  return urls.some(url => YOUTUBE_URL.test(url.trim())) ? 'YouTube' : null;
}

/**
 * yt-dlp ends a name with the video's 11-character ID. Weaker than a URL, so
 * it only marks the source and never changes how tags are read.
 */
export function videoSiteFromName(fileName: string): string | null {
  const id = /\[([A-Za-z0-9_-]{11})\](?: \(\d+\))?\.[^.]+$/.exec(fileName)?.[1];
  // Mixed case past the first letter, so a bracketed word does not count.
  return id && /[a-z]/.test(id) && /[A-Z]/.test(id.slice(1)) ? 'YouTube' : null;
}

/** `YYYY-MM-DD` from the date forms yt-dlp and NewPipe write. */
export function uploadDate(date: string | null): string | null {
  const match = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(date?.trim() ?? '');
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

export function artistSource(
  tags: Pick<Names, 'artists' | 'albumArtists'> & { album: string | null },
  site: string | null,
): ArtistSource {
  if (!tags.artists.length && !tags.albumArtists.length) return null;
  return site && !tags.album ? 'download' : 'tag';
}

/** What a song is called: its tags, under any names the user accepted. */
export function resolveNames(
  tags: Names,
  fileName: string,
  source: ArtistSource,
  accepted: { artist: string; title: string } | null,
): { title: string; artists: string[]; albumArtists: string[] } {
  if (accepted && source !== 'tag') {
    return {
      title: accepted.title,
      artists: [accepted.artist],
      albumArtists: [],
    };
  }
  return {
    title: tags.title || titleFromFilename(fileName),
    artists: tags.artists,
    albumArtists: tags.albumArtists,
  };
}

export type SuggestionRow = {
  uri: string;
  fileName: string;
  tagTitle: string | null;
  artistSource: ArtistSource;
};

export type Suggestion = {
  uri: string;
  fileName: string;
  artist: string;
  title: string;
};

/** Songs without a tagged artist whose name can be split. */
export function suggestNames(
  rows: readonly SuggestionRow[],
  known: ReadonlyMap<string, string>,
  handled: ReadonlySet<string>,
): Suggestion[] {
  return rows.flatMap(row => {
    if (row.artistSource === 'tag' || handled.has(row.uri)) return [];
    const guess = parseName(
      row.tagTitle ?? titleFromFilename(row.fileName),
      known,
    );
    return guess ? [{ uri: row.uri, fileName: row.fileName, ...guess }] : [];
  });
}

/**
 * Songs without an album share a title, so the artists tell their releases
 * apart. Otherwise one song's artist would show on all of them.
 */
export function releaseWithArtists(
  links: readonly { releaseId: string; artistId: string }[],
  artistIds: readonly string[],
): string | null {
  const byRelease = new Map<string, Set<string>>();
  for (const { releaseId, artistId } of links) {
    const set = byRelease.get(releaseId) ?? new Set<string>();
    byRelease.set(releaseId, set.add(artistId));
  }
  const wanted = new Set(artistIds);
  for (const [releaseId, set] of byRelease) {
    if (set.size === wanted.size && [...wanted].every(id => set.has(id))) {
      return releaseId;
    }
  }
  return null;
}
