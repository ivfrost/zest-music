import type { AppPreferences, ArtistImageSource } from '@/types/preferences';

/** Collapses the two image switches into one lookup strategy. */
export function artistImageSource(
  preferences: Pick<
    AppPreferences,
    'artistImages' | 'artistImageDeezerFallback'
  >,
): ArtistImageSource {
  if (preferences.artistImages === 'off') return 'off';
  return preferences.artistImageDeezerFallback
    ? 'wikimedia-deezer'
    : 'wikimedia';
}

/**
 * Resets the legacy default-on artist image lookup once. A user who already
 * made a choice on the consent screen has the migration flag set and is left
 * untouched.
 */
export function migrateArtistImagesPrivacy(preferences: AppPreferences): {
  preferences: AppPreferences;
  changed: boolean;
} {
  if (preferences.artistImagesPrivacyMigrated) {
    return { preferences, changed: false };
  }

  return {
    preferences: {
      ...preferences,
      artistImages: 'off',
      artistImageDeezerFallback: false,
      artistImagesPrivacyMigrated: true,
    },
    changed: true,
  };
}

/** Side of the square picture on the artist page, in dp. */
export const ARTIST_HERO_SIZE = 160;

/** Wikimedia only serves its standard thumbnail widths. */
const COMMONS_HERO_WIDTHS = [250, 330, 500, 960] as const;
const DEEZER_HERO_WIDTHS = [250, 500, 1000] as const;

/** The smallest download of each source that stays sharp on this screen. */
export function heroImageWidths(pixelRatio: number) {
  const pixels = Math.round(ARTIST_HERO_SIZE * pixelRatio);
  const cover = (widths: readonly number[]) =>
    widths.find(width => width >= pixels) ?? widths[widths.length - 1]!;
  return {
    commons: cover(COMMONS_HERO_WIDTHS),
    deezer: cover(DEEZER_HERO_WIDTHS),
  };
}
