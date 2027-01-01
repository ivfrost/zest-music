import type { AppPreferences } from '@/types/preferences';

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
      artistImagesPrivacyMigrated: true,
    },
    changed: true,
  };
}

/** Side of the square picture on the artist page, in dp. */
export const ARTIST_HERO_SIZE = 160;

/** Wikimedia only serves its standard thumbnail widths. */
const COMMONS_HERO_WIDTHS = [250, 330, 500, 960] as const;

/** The smallest download that stays sharp on this screen. */
export function heroImageWidth(pixelRatio: number): number {
  const pixels = Math.round(ARTIST_HERO_SIZE * pixelRatio);
  return (
    COMMONS_HERO_WIDTHS.find(width => width >= pixels) ?? COMMONS_HERO_WIDTHS[3]
  );
}
