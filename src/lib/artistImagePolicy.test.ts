import {
  heroImageWidth,
  migrateArtistImagesPrivacy,
} from '@/lib/artistImagePolicy';
import { AppPreferencesSchema } from '@/types/preferences';
import { describe, expect, it } from 'vitest';

describe('artist image privacy defaults', () => {
  it('defaults new preferences to off', () => {
    const preferences = AppPreferencesSchema.parse({});
    expect(preferences.artistImages).toBe('off');
    expect(preferences.artistImagesPrivacyMigrated).toBe(false);
  });

  it('resets legacy default-on lookups once on upgrade', () => {
    const legacy = AppPreferencesSchema.parse({
      artistImages: 'wikimedia',
    });
    const migrated = migrateArtistImagesPrivacy(legacy);
    expect(migrated.changed).toBe(true);
    expect(migrated.preferences.artistImages).toBe('off');
    expect(migrated.preferences.artistImagesPrivacyMigrated).toBe(true);
  });

  it('does not override a choice made on the new consent screen', () => {
    const chosen = AppPreferencesSchema.parse({
      artistImages: 'wikimedia',
      artistImagesPrivacyMigrated: true,
    });
    const migrated = migrateArtistImagesPrivacy(chosen);
    expect(migrated.changed).toBe(false);
    expect(migrated.preferences.artistImages).toBe('wikimedia');
  });
});

describe('heroImageWidth', () => {
  it.each([
    [1.5, 250],
    [2, 330],
    [2.625, 500],
    [3, 500],
    [3.5, 960],
    [4, 960],
  ])('covers a %sx screen with a %ipx Commons image', (ratio, width) => {
    expect(heroImageWidth(ratio)).toBe(width);
  });
});
