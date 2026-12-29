import { z } from 'zod';

export const TapBehaviorSchema = z.enum(['none', 'start-over', 'pause']);

const ArtistImagesSchema = z.enum(['off', 'wikimedia']);

export const ExternalSearchTargetSchema = z.enum([
  'youtube',
  'newpipe',
  'browser',
]);

export const AppPreferencesSchema = z.object({
  artistImages: ArtistImagesSchema.default('wikimedia'),
  // Opt-in: the only lookup that sends artist names to a non-Wikimedia server.
  artistImageDeezerFallback: z.boolean().default(false),
  currentPlayingTapBehavior: TapBehaviorSchema.default('none'),
  externalSearchTarget: ExternalSearchTargetSchema.default('youtube'),
  showLastPlayedTime: z.boolean().default(true),
});

export type AppPreferences = z.infer<typeof AppPreferencesSchema>;
export type TapBehavior = z.infer<typeof TapBehaviorSchema>;
export type ArtistImageSource = 'off' | 'wikimedia' | 'wikimedia-deezer';
export type ExternalSearchTarget = z.infer<typeof ExternalSearchTargetSchema>;
