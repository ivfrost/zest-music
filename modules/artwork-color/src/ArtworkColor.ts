import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type ArtworkColorModuleType = {
  dominantColor(uri: string): Promise<string | null>;
};

/**
 * `#RRGGBB` of a cover file, or null when it has no usable color. Rejects when
 * the file cannot be decoded, or where the module is absent (iOS, web).
 */
export async function dominantArtworkColor(
  uri: string,
): Promise<string | null> {
  if (Platform.OS !== 'android') {
    throw new Error('Artwork colors are Android only');
  }
  return requireNativeModule<ArtworkColorModuleType>(
    'ArtworkColor',
  ).dominantColor(uri);
}
