import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

/** Tag data as the native reader reports it. An empty string or 0 means absent. */
export type NativeAudioTags = {
  title: string;
  album: string;
  artists: string[];
  albumArtists: string[];
  trackNumber: number;
  discNumber: number;
  genres: string[];
  durationSeconds: number;
  releaseType: string[];
  releaseYear: number;
  musicBrainzAlbumId: string;
  musicBrainzReleaseGroupId: string;
  musicBrainzRecordingId: string;
  musicBrainzTrackId: string;
  musicBrainzArtistIds: string[];
  musicBrainzAlbumArtistIds: string[];
  artworkUri: string;
  /** Absent from dev clients built before these were added. */
  urls?: string[];
  date?: string;
  codec?: string;
  sampleRate?: number;
  bitsPerSample?: number;
};

/** What the audio stream itself says. 0 or an empty string means unknown. */
export type AudioProperties = {
  mimeType: string;
  bitrate: number;
  sampleRate: number;
  bitsPerSample: number;
  durationSeconds: number;
};

type AudioTagsModuleType = {
  read(uri: string): Promise<NativeAudioTags>;
  clearArtworkCache(): void;
  readProperties?(uri: string): Promise<AudioProperties>;
  readLyrics?(uri: string): Promise<string[] | null>;
  readText?(uri: string, maxBytes: number): Promise<string | null>;
};

let nativeModule: AudioTagsModuleType | null = null;

function getModule(): AudioTagsModuleType | null {
  if (Platform.OS !== 'android') return null;
  if (nativeModule) return nativeModule;

  try {
    nativeModule = requireNativeModule<AudioTagsModuleType>('AudioTags');
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

/**
 * Reads tags through the native parser. Returns null when the module is absent
 * (Expo Go, iOS) or the format is not supported. Callers then use the JS parser.
 */
export async function readAudioTags(
  uri: string,
): Promise<NativeAudioTags | null> {
  const module = getModule();
  if (!module) return null;

  try {
    return await module.read(uri);
  } catch {
    return null;
  }
}

/** Null where the stream cannot be read, or on an older dev client. */
export async function readAudioProperties(
  uri: string,
): Promise<AudioProperties | null> {
  try {
    return (await getModule()?.readProperties?.(uri)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Embedded lyrics only. Null when the native parser cannot read this format.
 * Unlike `readAudioTags`, a read error rejects, so it is not taken to mean
 * that the file has no lyrics.
 */
export async function readEmbeddedLyrics(
  uri: string,
): Promise<string[] | null> {
  return (await getModule()?.readLyrics?.(uri)) ?? null;
}

/** A small text file. Null when too large, binary or unsupported here. */
export async function readTextFile(
  uri: string,
  maxBytes = 524288,
): Promise<string | null> {
  return (await getModule()?.readText?.(uri, maxBytes)) ?? null;
}

/** Clears the per-release cover cache so the next scan picks up changed tags. */
export function clearAudioTagsArtworkCache(): void {
  const module = getModule();
  if (!module) return;

  try {
    module.clearArtworkCache();
  } catch {
    // Cache clearing is best effort; a stale entry is revalidated on use.
  }
}
