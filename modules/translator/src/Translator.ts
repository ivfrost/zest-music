import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type ModelFile = {
  role: string;
  url: string;
  size: number;
  md5: string;
};

export type Translator = {
  /** Android 9 or newer on a 64-bit ARM phone. */
  isSupported(): boolean;
  /** Downloaded directions, such as `ru-en`. */
  installed(): string[];
  download(pair: string, files: ModelFile[]): Promise<void>;
  remove(pair: string): Promise<void>;
  detectLanguage(
    text: string,
  ): Promise<{ code: string; confidence: number } | null>;
  /** `route` is one direction, or two that meet in English. */
  translate(text: string, route: string[]): Promise<string>;
};

let nativeModule: Translator | null | undefined;

/**
 * Android only; null elsewhere. Language detection works on every Android
 * phone, so ask `isSupported` before offering to translate.
 */
export function getTranslator(): Translator | null {
  if (nativeModule === undefined) {
    try {
      nativeModule =
        Platform.OS === 'android'
          ? requireNativeModule<Translator>('Translator')
          : null;
    } catch {
      nativeModule = null;
    }
  }
  return nativeModule;
}
