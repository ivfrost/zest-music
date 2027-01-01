import { z } from 'zod';

export const TapBehaviorSchema = z.enum(['none', 'start-over', 'pause']);

const ArtistImagesSchema = z.enum(['off', 'wikimedia']);

export const ExternalSearchTargetSchema = z.enum([
  'youtube',
  'newpipe',
  'browser',
]);

export const AppPreferencesSchema = z.object({
  artistImages: ArtistImagesSchema.default('off'),
  // Set after the one-time reset of legacy default-on lookups, or by an
  // explicit choice on the consent dialog.
  artistImagesPrivacyMigrated: z.boolean().default(false),
  // Separate opt-in: sends artist names to Deezer.
  artistImageDeezerFallback: z.boolean().default(false),
  // Off: archive Favorites of removed folders and restore them on re-add.
  forgetFavoritesOnRemoval: z.boolean().default(false),
  currentPlayingTapBehavior: TapBehaviorSchema.default('none'),
  externalSearchTarget: ExternalSearchTargetSchema.default('youtube'),
  showLastPlayedTime: z.boolean().default(true),
  // Halo behind the large artwork, in the cover's color. Android only.
  artworkGlow: z.boolean().default(true),
  // Lyrics over the artwork, kept across songs.
  showLyrics: z.boolean().default(false),
  // Opt-in through the consent dialog: asks LRCLIB for synced lyrics.
  downloadLyrics: z.boolean().default(false),
  // Opt-in through the consent dialog: asks MusicBrainz for English
  // titles and lyrics languages.
  musicBrainzLookup: z.boolean().default(false),
  // The player shows the title and lyrics in this language while on.
  translateOn: z.boolean().default(false),
  translationTarget: z.string().default('en'),
  // Source languages the user corrected, by a hash of the song's key. Kept
  // with the settings, so no cache clearing loses them.
  sourceCorrections: z.record(z.string(), z.string()).default({}),
});

export type AppPreferences = z.infer<typeof AppPreferencesSchema>;
export type TapBehavior = z.infer<typeof TapBehaviorSchema>;
export type ArtistImageSource = 'off' | 'wikimedia' | 'wikimedia-deezer';
export type ExternalSearchTarget = z.infer<typeof ExternalSearchTargetSchema>;
