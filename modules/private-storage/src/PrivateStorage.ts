import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type PrivateStorageModuleType = {
  getPrivateDirectory(): string;
};

let nativeModule: PrivateStorageModuleType | null = null;
let resolved = false;
let cachedDirectory: string | null = null;

/**
 * Returns the backup-excluded directory, or null when the native module is
 * unavailable. Callers must not fall back to a backed-up or temporary path.
 */
export function getPrivateDirectory(): string | null {
  if (Platform.OS === 'web') return null;
  if (resolved) return cachedDirectory;
  resolved = true;

  try {
    nativeModule =
      requireNativeModule<PrivateStorageModuleType>('PrivateStorage');
    cachedDirectory = nativeModule.getPrivateDirectory();
  } catch {
    nativeModule = null;
    cachedDirectory = null;
  }
  return cachedDirectory;
}
