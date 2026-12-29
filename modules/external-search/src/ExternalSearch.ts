import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type ExternalSearchModuleType = {
  openUrlInApp(url: string, packageName: string): Promise<boolean>;
  sendTextToApp(text: string, packageName: string): Promise<boolean>;
};

let nativeModule: ExternalSearchModuleType | null = null;

function getModule(): ExternalSearchModuleType | null {
  if (Platform.OS !== 'android') return null;
  if (nativeModule) return nativeModule;

  try {
    nativeModule =
      requireNativeModule<ExternalSearchModuleType>('ExternalSearch');
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

/**
 * Opens an http(s) URL in a specific Android app. Resolves false when the app
 * is not installed or does not handle the URL.
 */
export async function openUrlInApp(
  url: string,
  packageName: string,
): Promise<boolean> {
  const module = getModule();
  if (!module) return false;

  try {
    return await module.openUrlInApp(url, packageName);
  } catch {
    return false;
  }
}

/**
 * Shares plain text to a specific Android app. Resolves false when the app is
 * not installed or does not accept shared text.
 */
export async function sendTextToApp(
  text: string,
  packageName: string,
): Promise<boolean> {
  const module = getModule();
  if (!module) return false;

  try {
    return await module.sendTextToApp(text, packageName);
  } catch {
    return false;
  }
}
