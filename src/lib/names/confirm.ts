import { foldForSearch } from '@/lib/search';

import type { NameMatch } from './match';

type Names = { artist: string; title: string };

/** Everything applying a name writes. Empty strings mean there is none. */
export type Confirmed = Names & {
  artistMusicBrainzId: string | null;
  album: string;
  albumType: string | null;
  releaseGroupMusicBrainzId: string | null;
  artworkUri: string;
  found: boolean;
};

const key = (text: string) => foldForSearch(text.replace(/^the /i, ''));

/**
 * Settles a name together with its album and cover. Throws while any of them
 * is unknown, so a name is never applied half done.
 */
export async function confirmNames(
  names: Names,
  /** The user typed these names: they are kept as written. */
  edited: boolean,
  lookUp: (artist: string, title: string) => Promise<NameMatch | null>,
  cover: (releaseGroupMbid: string) => Promise<string | null>,
): Promise<Confirmed> {
  const answer = await lookUp(names.artist, names.title);
  const match =
    answer &&
    (!edited ||
      (key(answer.artist) === key(names.artist) &&
        key(answer.title) === key(names.title)))
      ? answer
      : null;
  const group = match?.releaseGroupMbid ?? null;
  const artworkUri = group ? await cover(group) : '';
  if (artworkUri === null) throw new Error('Cover unavailable');
  const { artist, title } = !edited && match ? match : names;
  return {
    artist,
    title,
    artistMusicBrainzId:
      match && match.artist === artist ? match.artistMbid : null,
    album: match?.album ?? '',
    albumType: match?.albumType ?? null,
    releaseGroupMusicBrainzId: group,
    artworkUri,
    found: match !== null,
  };
}
