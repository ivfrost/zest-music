import { getPreferences } from '@/lib/preferences';
import type { ExternalSearchTarget } from '@/types/preferences';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { openUrlInApp, sendTextToApp } from '../../modules/external-search';

const YOUTUBE_PACKAGE = 'com.google.android.youtube';
const NEWPIPE_PACKAGE = 'org.schabi.newpipe';
const CHROME_PACKAGE = 'com.android.chrome';

export type ExternalSearchTargetOption = {
  value: ExternalSearchTarget;
  label: string;
};

/** Apps offered in Settings on this platform, in display order. */
export function externalSearchTargets(): ExternalSearchTargetOption[] {
  if (Platform.OS === 'android') {
    return [
      { value: 'youtube', label: 'YouTube app' },
      { value: 'newpipe', label: 'NewPipe' },
      { value: 'browser', label: 'Browser' },
    ];
  }
  if (Platform.OS === 'ios') {
    return [
      { value: 'youtube', label: 'YouTube app' },
      { value: 'browser', label: 'Browser' },
    ];
  }
  return [];
}

/** Falls back when the saved target is not offered on this platform. */
export function effectiveExternalSearchTarget(
  target: ExternalSearchTarget,
): ExternalSearchTarget {
  if (Platform.OS === 'web') return 'browser';
  return externalSearchTargets().some(option => option.value === target)
    ? target
    : 'youtube';
}

export function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(
    query.trim(),
  )}`;
}

async function tryOpenUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Tries the chosen app first, then opens the YouTube search page with the
 * platform's default handler. Nothing in the app makes a network request.
 */
async function openWithFallback(
  attempt: () => Promise<boolean>,
  fallbackUrl: string,
): Promise<boolean> {
  if (await attempt()) return true;
  if (await tryOpenUrl(fallbackUrl)) return true;
  console.warn('[ExternalSearch] Could not open YouTube search');
  return false;
}

/**
 * Opens a YouTube search for the query in the app chosen in Settings.
 * Returns false when the query is empty or no handler could be opened.
 */
export async function openExternalSearch(rawQuery: string): Promise<boolean> {
  const query = rawQuery.trim();
  if (!query) return false;

  const url = youtubeSearchUrl(query);
  const target = effectiveExternalSearchTarget(
    getPreferences().externalSearchTarget,
  );

  if (target === 'newpipe') {
    // NewPipe has no search deep link. Shared plain text opens its search.
    return openWithFallback(() => sendTextToApp(query, NEWPIPE_PACKAGE), url);
  }

  if (target === 'youtube') {
    if (Platform.OS === 'android') {
      return openWithFallback(() => openUrlInApp(url, YOUTUBE_PACKAGE), url);
    }
    if (Platform.OS === 'ios') {
      const schemeUrl = `youtube://results?search_query=${encodeURIComponent(
        query,
      )}`;
      return openWithFallback(() => tryOpenUrl(schemeUrl), url);
    }
  }

  if (Platform.OS === 'android') {
    return openWithFallback(() => openUrlInApp(url, CHROME_PACKAGE), url);
  }
  return tryOpenUrl(url);
}
