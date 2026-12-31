import { getPrivateDatabase, isPrivateStorageAvailable } from '@/db/privateDb';
import { USER_AGENT } from '@/lib/http';
import { musicBrainzQueue } from '@/lib/musicbrainzQueue';
import { getPreferences } from '@/lib/preferences';
import { useSyncExternalStore } from 'react';

import { createArtistNameFinder } from './artistName';
import { type TitleQuery, type TitleResult, createTitleFinder } from './lookup';
import { type TitleStore, createTitleStore } from './store';

let store: TitleStore | null = null;
const getStore = () => {
  if (!store && isPrivateStorageAvailable()) {
    store = createTitleStore(getPrivateDatabase());
  }
  return store;
};

let titles: ReadonlyMap<string, string> | null = null;
const listeners = new Set<() => void>();

function refresh() {
  titles = null;
  for (const listener of listeners) listener();
}

function snapshot() {
  if (!titles) titles = getStore()?.titles() ?? new Map();
  return titles;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** English titles by song key. */
export function useEnglishTitles(): ReadonlyMap<string, string> {
  return useSyncExternalStore(subscribe, snapshot);
}

const find = createTitleFinder({
  fetch: (url, init) => fetch(url, init),
  userAgent: USER_AGENT,
  now: () => Date.now(),
  queue: musicBrainzQueue,
  hasConsent: () => getPreferences().musicBrainzLookup,
  store: {
    get: (key, now) => getStore()?.get(key, now) ?? null,
    put: (key, title, expiresAt) => getStore()?.put(key, title, expiresAt),
  },
});

export async function findEnglishTitle(
  query: TitleQuery,
): Promise<TitleResult> {
  const result = await find(query);
  if (result.status === 'found') refresh();
  return result;
}

/** The album's English title; it also appears in `useEnglishTitles`. */
export async function findEnglishAlbum(
  query: TitleQuery,
  key: string,
): Promise<string | null> {
  const title = await find.album(query, key);
  if (title) refresh();
  return title;
}

const findArtist = createArtistNameFinder({
  fetch: (url, init) => fetch(url, init),
  userAgent: USER_AGENT,
  queue: musicBrainzQueue,
});

const ARTIST_MISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** MusicBrainz's name for an artist in a language, remembered like a title. */
export async function findArtistName(
  artistId: string,
  language: string,
  key: string,
): Promise<string | null> {
  const cached = getStore()?.get(key, Date.now());
  if (cached) return cached.title;
  if (!getPreferences().musicBrainzLookup) return null;
  try {
    const name = await findArtist(artistId, language);
    getStore()?.put(key, name, Date.now() + ARTIST_MISS_TTL_MS);
    if (name) refresh();
    return name;
  } catch {
    return null;
  }
}
