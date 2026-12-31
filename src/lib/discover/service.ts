import { getPrivateDatabase, isPrivateStorageAvailable } from '@/db/privateDb';
import { USER_AGENT } from '@/lib/http';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import type { Recommendation } from '@/lib/listenbrainz/store';
import { createListenBrainzStore } from '@/lib/listenbrainz/store';
import { musicBrainzQueue } from '@/lib/musicbrainzQueue';
import { createLinkFinder } from './links';
import { type DiscoverStore, createDiscoverStore } from './store';

const listeners = new Set<() => void>();
let version = 0;
let store: DiscoverStore | null = null;

export function subscribeDiscover(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getDiscoverVersion = () => version;

export function notifyDiscover(): void {
  version += 1;
  for (const listener of listeners) listener();
}

export function getDiscoverStore(): DiscoverStore | null {
  if (!store && isPrivateStorageAvailable()) {
    store = createDiscoverStore(getPrivateDatabase());
  }
  return store;
}

export function getCachedRecommendations(): Recommendation[] {
  return isPrivateStorageAvailable()
    ? createListenBrainzStore(getPrivateDatabase()).recommendations()
    : [];
}

/** Unforced, this asks at most twice a day. Nothing is sent while off. */
export async function updateRecommendations(force: boolean): Promise<void> {
  const result = await getListenBrainz()?.refreshRecommendations(force);
  if (result === 'updated') notifyDiscover();
}

export const findStoreLinks = createLinkFinder({
  queue: musicBrainzQueue,
  fetch: (url, init) => fetch(url, init),
  userAgent: USER_AGENT,
  now: () => Date.now(),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  cache: {
    getLinks: (key, now) => getDiscoverStore()?.getLinks(key, now) ?? null,
    putLinks: (key, urls, expiresAt) =>
      getDiscoverStore()?.putLinks(key, urls, expiresAt),
  },
});
