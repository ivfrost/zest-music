import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type ScannedAudioFile = {
  uri: string;
  name: string;
  size: number;
  lastModified: number;
};

export type ScanDirectoryResult = {
  files: ScannedAudioFile[];
  complete: boolean;
};

type LibraryScanModuleType = {
  scanDirectory(
    uri: string,
    extensions: string[],
  ): Promise<ScanDirectoryResult>;
};

let nativeModule: LibraryScanModuleType | null | undefined;

function getModule(): LibraryScanModuleType | null {
  if (Platform.OS !== 'android') return null;
  if (nativeModule !== undefined) return nativeModule;

  try {
    nativeModule = requireNativeModule<LibraryScanModuleType>('LibraryScan');
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

/**
 * Lists the audio files under a SAF folder tree on a native IO thread. Returns
 * null when the native module is unavailable so callers can fall back to the
 * JavaScript directory walk.
 */
export async function scanAudioDirectory(
  uri: string,
  extensions: string[],
): Promise<ScanDirectoryResult | null> {
  const module = getModule();
  if (!module) return null;

  try {
    return await module.scanDirectory(uri, extensions);
  } catch {
    return null;
  }
}
