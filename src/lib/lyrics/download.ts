/** Connects the downloader to the network, the database and the app. */
import { getPreferences } from '@/lib/preferences';
import {
  addNetworkStateListener,
  getNetworkStateAsync,
  type NetworkState,
} from 'expo-network';
import { AppState } from 'react-native';
import { getLyricsDatabase } from './database';
import { createDownloader } from './downloader';
import { type TrackQuery, requestLyrics } from './lrclib';
import { deleteDownloads, pendingDownloads, saveDownload } from './store';

const TIMEOUT_MS = 15_000;

let library: readonly TrackQuery[] = [];

const isOnline = (state: NetworkState) =>
  state.isConnected !== false && state.isInternetReachable !== false;

async function database() {
  const db = await getLyricsDatabase();
  if (!db) throw new Error('Private storage is unavailable');
  return db;
}

export const lyricsDownloader = createDownloader({
  // Set only by the consent dialog. Never runs in the background.
  enabled: () =>
    getPreferences().downloadLyrics && AppState.currentState === 'active',
  pending: async () => pendingDownloads(await database(), library, Date.now()),
  request: async (query, signal) => {
    const request = new AbortController();
    const abort = () => request.abort();
    signal.addEventListener('abort', abort);
    const timeout = setTimeout(abort, TIMEOUT_MS);
    try {
      return await requestLyrics(query, fetch, request.signal);
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
    }
  },
  save: async (query, { kind, raw }) =>
    saveDownload(await database(), query, kind, raw, Date.now()),
  online: async () => isOnline(await getNetworkStateAsync()),
  waitForOnline: signal =>
    new Promise(resolve => {
      const done = () => {
        subscription.remove();
        signal.removeEventListener('abort', done);
        resolve();
      };
      const subscription = addNetworkStateListener(state => {
        if (isOnline(state)) done();
      });
      signal.addEventListener('abort', done);
      if (signal.aborted) done();
      // The connection may have come back before the listener was added.
      void getNetworkStateAsync().then(state => {
        if (isOnline(state)) done();
      });
    }),
  sleep: (ms, signal) =>
    new Promise(resolve => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done);
      if (signal.aborted) done();
    }),
  now: () => Date.now(),
  random: Math.random,
});

export function setDownloadLibrary(tracks: readonly TrackQuery[]): void {
  library = tracks;
}

/** Call with the download already switched off, or it starts over. */
export async function deleteDownloadedLyrics(): Promise<void> {
  // A save already under way must land before the delete.
  await lyricsDownloader.stop();
  const db = await getLyricsDatabase();
  if (db) await deleteDownloads(db);
}
