import { getPrivateDatabase, isPrivateStorageAvailable } from '@/db/privateDb';
import { USER_AGENT } from '@/lib/http';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createListenBrainzStore } from './store';
import { type ListenBrainzSyncEngine, createListenBrainzSync } from './sync';

const TOKEN_KEY = 'listenbrainz_token';

let engine: ListenBrainzSyncEngine | null = null;

/** Null without private storage: nothing is kept or sent then. */
export function getListenBrainz(): ListenBrainzSyncEngine | null {
  if (engine) return engine;
  if (!isPrivateStorageAvailable()) return null;
  engine = createListenBrainzSync({
    store: createListenBrainzStore(getPrivateDatabase()),
    tokens: {
      get: () => SecureStore.getItemAsync(TOKEN_KEY),
      set: token => SecureStore.setItemAsync(TOKEN_KEY, token),
      delete: () => SecureStore.deleteItemAsync(TOKEN_KEY),
    },
    fetch: (url, init) => fetch(url, init),
    userAgent: USER_AGENT,
    clientVersion: Constants.expoConfig?.version ?? '1.0.0',
    now: () => Date.now(),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    schedule: (task, ms) => {
      const timer = setTimeout(task, ms);
      return () => clearTimeout(timer);
    },
  });
  return engine;
}
