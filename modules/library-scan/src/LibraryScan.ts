import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type ScannedSidecar = {
  uri: string;
  size: number;
  lastModified: number;
};

export type ScannedAudioFile = {
  uri: string;
  name: string;
  size: number;
  lastModified: number;
  /** The `.lrc` next to this file with the same base name. */
  sidecar: ScannedSidecar | null;
};

export type ScanDirectoryResult = {
  files: ScannedAudioFile[];
  complete: boolean;
};

export type MediaStoreWatch = {
  stop: () => void;
};

type MediaStoreChangeEvent = {
  reason?: string;
};

type LibraryScanModuleType = {
  scanDirectory(
    uri: string,
    extensions: string[],
  ): Promise<ScanDirectoryResult>;
  startWatching(): Promise<boolean>;
  stopWatching(): Promise<void>;
  addListener(
    eventName: 'onMediaStoreChange',
    listener: (event: MediaStoreChangeEvent) => void,
  ): { remove: () => void };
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

/**
 * Subscribes to MediaStore audio changes while the app process is alive.
 * Returns null when the native module or permission is unavailable.
 */
export async function startMediaStoreWatch(
  onChange: () => void,
): Promise<MediaStoreWatch | null> {
  const module = getModule();
  if (!module) return null;

  try {
    const started = await module.startWatching();
    if (!started) return null;
    const subscription = module.addListener('onMediaStoreChange', () => {
      onChange();
    });
    return {
      stop() {
        subscription.remove();
        void module.stopWatching().catch(() => {});
      },
    };
  } catch {
    return null;
  }
}
