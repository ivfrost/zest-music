import {
  FAVORITES_PLAYLIST_COVER,
  getPlaylistCoverPreset,
} from '@/lib/playlistCovers';

/**
 * Stored in `cover_icon` while "Song artwork" is on, so Favorites remembers
 * its chosen icon. It matches no preset, so it reads as artwork mode.
 */
const ARTWORK_PREFIX = 'art:';

export type CoverChoice = { icon: string; color: string };

/** The icon and color chosen for Favorites; star on ochre when there is none. */
export function chosenFavoritesCover(
  coverIcon: string | null,
  coverColor: string | null,
): CoverChoice {
  const icon = coverIcon?.startsWith(ARTWORK_PREFIX)
    ? coverIcon.slice(ARTWORK_PREFIX.length)
    : coverIcon;
  return getPlaylistCoverPreset(icon, coverColor) && icon && coverColor
    ? { icon, color: coverColor }
    : { ...FAVORITES_PLAYLIST_COVER };
}

export function artworkModeCover(choice: CoverChoice): CoverChoice {
  return { icon: `${ARTWORK_PREFIX}${choice.icon}`, color: choice.color };
}

/**
 * The song that supplies the Favorites artwork. A chosen song that left the
 * playlist supplies none, so the icon shows instead of another song's art.
 */
export function favoritesArtworkSongId(
  storedSongId: string | null,
  firstSongId: string | null,
  isMember: (songId: string) => boolean,
): string | null {
  if (!storedSongId) return firstSongId;
  return isMember(storedSongId) ? storedSongId : null;
}
