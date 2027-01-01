import { checkedCovers } from '@/lib/names/checks';
import { audioEngine } from '@/audio/audioEngine';
import {
  deleteSongsBatch,
  deleteSongsByUriPrefix,
  deleteSongsByUris,
  mergeDuplicateArtists,
  purgeOrphanedRows,
  readIndexedFiles,
  readLibrary,
  readReferencedArtworkUris,
} from '@/db/library';
import { archiveFavoritesForSongs } from '@/db/relink';
import {
  loadLibrarySnapshot,
  saveLibrarySnapshot,
} from '@/lib/librarySnapshot';
import { indexLyrics, removeLyricsExcept } from '@/lib/lyrics/library';
import type { LyricsFile } from '@/lib/lyrics/read';
import {
  CURRENT_METADATA_REVISION,
  type LibraryAudioFile,
  indexAudioFiles,
} from '@/lib/musicIndexer';
import {
  addMusicLocation,
  loadMusicLocations,
  loadMusicScanTimes,
  removeMusicLocation,
  saveMusicScanTimes,
} from '@/lib/musicLocations';
import {
  clearStoredArtworkCache,
  collectAudioUris,
  createProgressFlusher,
  isAudioFile,
  pruneCoverFiles,
  supportedAudioExtensions,
} from '@/lib/musicScan';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import type { Artist } from '@/types/artists';
import type { MusicLocation } from '@/types/musicLocation';
import type { ReleaseSummary } from '@/types/releases';
import type { Song } from '@/types/songs';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { Directory, type File } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import {
  type PropsWithChildren,
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { clearAudioTagsArtworkCache } from '../../modules/audio-tags';
import {
  type MediaStoreWatch,
  scanAudioDirectory,
  startMediaStoreWatch,
} from '../../modules/library-scan';

const PURGE_BATCH_SIZE = 200;
const INDEX_BATCH_SIZE = 25;
const SONG_REPORT_INTERVAL_MS = 250;
/** A location is not walked again automatically within this window. */
const RESCAN_WINDOW_MS = 2 * 60 * 1000;

async function ensureMediaStorePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const permission =
    Number(Platform.Version) >= 33
      ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO
      : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
  try {
    if (await PermissionsAndroid.check(permission)) return true;
    const result = await PermissionsAndroid.request(permission);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

type MusicLocationsContextValue = {
  locations: MusicLocation[];
  songs: Song[];
  artists: Artist[];
  releases: ReleaseSummary[];
  /** Display data for a track still playing after its folder was removed. */
  removedNowPlaying: {
    title: string;
    artist: string;
    album: string | null;
    artworkUri: string | null;
  } | null;
  isScanning: boolean;
  scanningLocationUri: string | null;
  scanningSongTitle: string | null;
  scanningAction: 'scan' | 'remove';
  addLocation: (location: MusicLocation) => Promise<MusicLocation[]>;
  removeAllMusicLocations: () => Promise<MusicLocation[]>;
  removeLocation: (location: MusicLocation) => Promise<MusicLocation[]>;
  removeMissingSong: (uri: string) => Promise<void>;
  refresh: () => Promise<MusicLocation[]>;
  reloadLibrary: () => Promise<void>;
  releaseById: Map<string, ReleaseSummary>;
  artistNameById: Map<string, string>;
};

export const MusicLocationsContext =
  createContext<MusicLocationsContextValue | null>(null);

export function MusicLocationsProvider({ children }: PropsWithChildren) {
  const sqlite = useSQLiteContext();
  const db = useMemo(() => drizzle(sqlite), [sqlite]);
  const scanGeneration = useRef(0);
  /** Generation id of the scan currently running, if any. */
  const scanInFlight = useRef<number | null>(null);
  /** Last complete walk time per saved location URI. */
  const lastScannedAt = useRef(new Map<string, number>());
  /** True once the live SQLite library has been published once. */
  const libraryLoaded = useRef(false);
  const locationRevision = useRef(0);
  const locationsRef = useRef<MusicLocation[]>([]);
  const [locations, setLocations] = useState<MusicLocation[]>([]);
  locationsRef.current = locations;
  const [songs, setSongs] = useState<Song[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [releases, setReleases] = useState<ReleaseSummary[]>([]);
  const [isScanning, setIsScanning] = useState(true);
  const [scanningLocationUri, setScanningLocationUri] = useState<string | null>(
    null,
  );
  const [scanningSongTitle, setScanningSongTitle] = useState<string | null>(
    null,
  );
  const [scanningAction, setScanningAction] = useState<'scan' | 'remove'>(
    'scan',
  );

  const lastSongReport = useRef(0);
  // Indexing is much faster than rendering, so only surface the newest title.
  const reportSong = useCallback((title: string) => {
    const now = Date.now();
    if (now - lastSongReport.current < SONG_REPORT_INTERVAL_MS) return;
    lastSongReport.current = now;
    setScanningSongTitle(title);
  }, []);

  // Mirrors of the published state, readable by callbacks without re-creating them.
  const songsRef = useRef<Song[]>([]);
  const artistsRef = useRef<Artist[]>([]);
  const releasesRef = useRef<ReleaseSummary[]>([]);
  /** Song kept on screen while it plays after its folder was removed. */
  const removedSongRef = useRef<Song | null>(null);
  const [removedNowPlaying, setRemovedNowPlaying] = useState<{
    title: string;
    artist: string;
    album: string | null;
    artworkUri: string | null;
  } | null>(null);

  const pruneArtwork = useCallback(async () => {
    // A track that stays on screen after its rows are deleted also keeps its cover.
    if (removedSongRef.current) return;
    const referenced = await readReferencedArtworkUris(db);
    for (const uri of checkedCovers()) referenced.add(uri);
    pruneCoverFiles(referenced);
  }, [db]);

  // Snapshots the playing track before its rows are deleted. The player keeps
  // showing it, artwork included, until playback moves on.
  const retainNowPlaying = useCallback(
    (wasRemoved: (song: Song) => boolean) => {
      const currentUri = audioEngine.getSnapshot().currentUri;
      if (!currentUri) return;
      const playingSong = songsRef.current.find(
        song => song.uri === currentUri,
      );
      if (!playingSong || !wasRemoved(playingSong)) return;

      const artistNames = artistsRef.current
        .filter(artist => playingSong.artistIds.includes(artist.id))
        .map(artist => artist.name)
        .filter(Boolean);
      const release =
        releasesRef.current.find(
          release => release.id === playingSong.releaseId,
        ) ?? null;
      removedSongRef.current = playingSong;
      setRemovedNowPlaying({
        title: playingSong.title,
        artist: artistNames.join(', ') || 'Unknown Artist',
        album: release?.title ?? null,
        artworkUri: release?.artworkUri ?? null,
      });
    },
    [],
  );

  const loadLibraryFromDatabase = useCallback(
    async (source: string, shouldApply?: () => boolean): Promise<Song[]> => {
      const library = await readLibrary(db, source);
      // A superseded scan must not publish its snapshot over newer state.
      if (shouldApply && !shouldApply()) return library.songs;
      libraryLoaded.current = true;

      // Stop overriding the player once the track is gone for good or back in the
      // library. The lists themselves never contain it.
      const removedSong = removedSongRef.current;
      if (
        removedSong &&
        (removedSong.uri !== audioEngine.getSnapshot().currentUri ||
          library.songs.some(song => song.uri === removedSong.uri))
      ) {
        removedSongRef.current = null;
        setRemovedNowPlaying(null);
      }

      songsRef.current = library.songs;
      artistsRef.current = library.artists;
      releasesRef.current = library.releases;
      setSongs(library.songs);
      setArtists(library.artists);
      setReleases(library.releases);
      if (!source.endsWith('-cached')) {
        void saveLibrarySnapshot({
          songs: library.songs,
          artists: library.artists,
          releases: library.releases,
        });
      }
      return library.songs;
    },
    [db],
  );

  // Drops the override once playback leaves the removed track.
  useEffect(() => {
    let lastUri = audioEngine.getSnapshot().currentUri;
    const unsubscribe = audioEngine.subscribe(() => {
      const currentUri = audioEngine.getSnapshot().currentUri;
      if (currentUri === lastUri) return;
      lastUri = currentUri;

      const removedSong = removedSongRef.current;
      if (!removedSong || removedSong.uri === currentUri) return;
      removedSongRef.current = null;
      setRemovedNowPlaying(null);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  const dropRemovedLyrics = useCallback(async () => {
    try {
      const live = await readIndexedFiles(db);
      await removeLyricsExcept(new Set(live.keys()));
    } catch (error) {
      console.warn('[Lyrics] Could not remove old lyrics:', error);
    }
  }, [db]);

  const scanLocations = useCallback(
    async (
      savedLocations: MusicLocation[],
      source = 'scan',
    ): Promise<Song[]> => {
      const generation = ++scanGeneration.current;
      scanInFlight.current = generation;
      const isCancelled = () => generation !== scanGeneration.current;

      clearStoredArtworkCache();
      clearAudioTagsArtworkCache();
      const needsReleaseYearBackfill =
        (await storage.getItem(STORAGE_KEYS.releaseYearBackfill)) !== '1';

      // Rows indexed before mtime was stored have a null marker and match on size
      // alone. An upgrade therefore does not rescan the whole library once.
      const indexed = await readIndexedFiles(db);

      const pending: LibraryAudioFile[] = [];
      /** Every file seen, changed or not: a `.lrc` can change on its own. */
      const walked: LyricsFile[] = [];
      let didChange = false;
      const changed = (file: LibraryAudioFile) => {
        if (needsReleaseYearBackfill) return true;
        const entry = indexed.get(file.uri);
        if (!entry) return true;
        if ((entry.metadataRevision ?? 0) < CURRENT_METADATA_REVISION) {
          return true;
        }
        return (
          entry.size !== file.size ||
          (entry.lastModified !== null &&
            entry.lastModified !== file.lastModified)
        );
      };

      async function flush(): Promise<void> {
        const batch = pending.splice(0);
        if (batch.length === 0) return;
        try {
          await indexAudioFiles(db, batch, reportSong);
        } catch (error) {
          console.warn(`Could not index ${batch.length} music files:`, error);
        }
        for (const file of batch) {
          indexed.set(file.uri, {
            size: file.size,
            lastModified: file.lastModified,
            metadataRevision: CURRENT_METADATA_REVISION,
          });
        }
        didChange = true;
      }

      /**
       * Walks a directory tree and records every audio URI it sees. Returns
       * false when any directory could not be listed: a partial walk cannot
       * prove the missing files are gone, so callers must not purge them.
       */
      async function visit(
        directory: Directory,
        seen: Set<string>,
      ): Promise<boolean> {
        let items: ReturnType<Directory['list']>;
        try {
          items = directory.list();
        } catch (error) {
          console.warn(`Could not list ${directory.uri}:`, error);
          return false;
        }

        let complete = true;
        for (const item of items) {
          if (isCancelled()) return false;
          if (item instanceof Directory) {
            if (!(await visit(item, seen))) complete = false;
            continue;
          }
          if (!isAudioFile(item)) continue;
          const file: LibraryAudioFile = {
            uri: item.uri,
            name: item.name,
            size: item.size,
            lastModified: item.lastModified,
          };
          seen.add(file.uri);
          walked.push(file);

          // A large SAF folder would otherwise hold the JS thread for the whole walk.
          if (seen.size % 100 === 0) {
            await new Promise(resolve => setTimeout(resolve, 0));
          }

          if (!changed(file)) continue;
          pending.push(file);
          if (pending.length >= INDEX_BATCH_SIZE) await flush();
        }
        return complete;
      }

      const audioExtensions = [...supportedAudioExtensions];

      if (isCancelled()) return [];

      let allLocationsWalked = true;
      try {
        for (const location of savedLocations) {
          if (isCancelled()) return [];
          setScanningAction('scan');
          setScanningLocationUri(location.uri);
          setScanningSongTitle(null);

          // Songs whose rows exist but whose files the walk did not find are gone.
          // A failed or partial walk leaves the location's rows untouched.
          const seen = new Set<string>();
          try {
            const nativeResult = await scanAudioDirectory(
              location.uri,
              audioExtensions,
            );
            let complete: boolean;
            if (nativeResult) {
              complete = nativeResult.complete;
              for (const file of nativeResult.files) {
                if (isCancelled()) return [];
                seen.add(file.uri);
                walked.push(file);
                if (!changed(file)) continue;
                pending.push(file);
                if (pending.length >= INDEX_BATCH_SIZE) await flush();
              }
            } else {
              complete = await visit(new Directory(location.uri), seen);
            }
            await flush();
            if (isCancelled()) return [];
            if (!complete) {
              allLocationsWalked = false;
              console.warn(
                `Skipping missing-song cleanup for ${location.uri}: walk incomplete`,
              );
              continue;
            }
            const prefix = location.uri.endsWith('/')
              ? location.uri
              : `${location.uri}/`;
            const missing = [...indexed.keys()].filter(
              uri => uri.startsWith(prefix) && !seen.has(uri),
            );
            retainNowPlaying(song => missing.includes(song.uri));
            if (missing.length > 0) {
              await archiveFavoritesForSongs(
                db,
                songsRef.current.filter(song => missing.includes(song.uri)),
              );
            }

            for (let i = 0; i < missing.length; i += PURGE_BATCH_SIZE) {
              if (isCancelled()) return [];
              await deleteSongsByUris(
                db,
                missing.slice(i, i + PURGE_BATCH_SIZE),
              );
            }
            if (missing.length > 0) await purgeOrphanedRows(db);
            if (missing.length > 0) didChange = true;
            lastScannedAt.current.set(location.uri, Date.now());
            void saveMusicScanTimes(lastScannedAt.current);
          } catch (error) {
            allLocationsWalked = false;
            console.warn(`Could not scan music folder ${location.uri}:`, error);
          }
        }
      } finally {
        // A superseded scan must not clear the folder the newer scan announced.
        if (!isCancelled()) {
          setScanningLocationUri(null);
          setScanningSongTitle(null);
          setScanningAction('scan');
        }
        if (scanInFlight.current === generation) scanInFlight.current = null;
      }

      if (isCancelled()) return [];
      if (needsReleaseYearBackfill && allLocationsWalked) {
        await storage.setItem(STORAGE_KEYS.releaseYearBackfill, '1');
      }
      await pruneArtwork();
      await dropRemovedLyrics();
      // A folder removed meanwhile must not be indexed again.
      if (!isCancelled()) indexLyrics(walked);
      // Publish the new library once after the walk instead of in batches.
      if (!didChange) return songsRef.current;
      return loadLibraryFromDatabase(source, () => !isCancelled());
    },
    [
      db,
      loadLibraryFromDatabase,
      reportSong,
      retainNowPlaying,
      pruneArtwork,
      dropRemovedLyrics,
    ],
  );

  const refresh = useCallback(
    async (source = 'refresh', scan = true) => {
      const revisionAtStart = locationRevision.current;
      if (scan) setIsScanning(true);
      try {
        const loaded = await loadMusicLocations();
        if (__DEV__)
          console.info('[MusicLibrary] Read saved music locations', {
            source,
            locationCount: loaded.length,
          });
        if (revisionAtStart === locationRevision.current) setLocations(loaded);
        await mergeDuplicateArtists(db);
        await loadLibraryFromDatabase(`${source}-cached`);
        if (scan && revisionAtStart === locationRevision.current) {
          await scanLocations(loaded, source);
        }
        return loaded;
      } finally {
        setIsScanning(false);
      }
    },
    [db, loadLibraryFromDatabase, scanLocations],
  );

  useEffect(() => {
    let cancelled = false;
    void loadLibrarySnapshot()
      .then(snapshot => {
        if (cancelled || !snapshot || libraryLoaded.current) return;
        songsRef.current = snapshot.songs;
        artistsRef.current = snapshot.artists;
        releasesRef.current = snapshot.releases;
        setSongs(snapshot.songs);
        setArtists(snapshot.artists);
        setReleases(snapshot.releases);
      })
      .catch(() => {});
    void (async () => {
      try {
        const [loaded, savedTimes, releaseYearBackfill] = await Promise.all([
          refresh('app-boot', false),
          loadMusicScanTimes(),
          storage.getItem(STORAGE_KEYS.releaseYearBackfill),
        ]);
        if (cancelled) return;
        const needsReleaseYearBackfill = releaseYearBackfill !== '1';
        const indexedAtBoot = await readIndexedFiles(db);
        const needsMetadataReindex = [...indexedAtBoot.values()].some(
          entry => (entry.metadataRevision ?? 0) < CURRENT_METADATA_REVISION,
        );

        const known = new Set(loaded.map(location => location.uri));
        lastScannedAt.current = new Map(
          [...savedTimes].filter(([uri]) => known.has(uri)),
        );

        const now = Date.now();
        const stale = loaded.filter(
          location =>
            needsReleaseYearBackfill ||
            needsMetadataReindex ||
            now - (lastScannedAt.current.get(location.uri) ?? 0) >=
              RESCAN_WINDOW_MS,
        );
        if (stale.length === 0) return;

        // The cached library is on screen by now. Walk the folders on the next tick so
        // they do not compete with the first render for the JS thread.
        setTimeout(() => {
          if (cancelled) return;
          setIsScanning(true);
          scanLocations(stale, 'app-boot')
            .catch(error =>
              console.warn('Unable to scan music folders:', error),
            )
            .finally(() => setIsScanning(false));
        }, 0);
      } catch (error) {
        console.warn('Unable to load music library:', error);
      }
    })();
    return () => {
      cancelled = true;
      // Stop an in-flight scan before the provider's DB connection closes.
      scanGeneration.current += 1;
    };
  }, [refresh, scanLocations]);

  // A foreground scan picks up files added or removed while the app was away.
  // Skip locations walked recently and never overlap a running scan.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const loaded = locationsRef.current;
      if (state !== 'active' || loaded.length === 0) return;
      if (scanInFlight.current !== null) return;

      const now = Date.now();
      const stale = loaded.filter(
        location =>
          now - (lastScannedAt.current.get(location.uri) ?? 0) >=
          RESCAN_WINDOW_MS,
      );
      if (stale.length === 0) return;

      setIsScanning(true);
      scanLocations(stale, 'foreground')
        .catch(error => console.warn('Unable to scan music folders:', error))
        .finally(() => {
          if (scanInFlight.current === null) setIsScanning(false);
        });
    });
    return () => subscription.remove();
  }, [scanLocations]);

  // MediaStore observer catches files dropped into shared storage while the app
  // stays focused. Manual Rescan remains the fallback for non-MediaStore
  // providers and dead-process gaps.
  const hasLocations = locations.length > 0;
  useEffect(() => {
    if (!hasLocations) return;
    let cancelled = false;
    let watch: MediaStoreWatch | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerScan = () => {
      if (cancelled) return;
      const loaded = locationsRef.current;
      if (loaded.length === 0) return;
      if (scanInFlight.current !== null) {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(triggerScan, 1_500);
        return;
      }
      setIsScanning(true);
      scanLocations(loaded, 'media-store')
        .catch(error => console.warn('Unable to scan music folders:', error))
        .finally(() => {
          if (scanInFlight.current === null) setIsScanning(false);
        });
    };

    void (async () => {
      const granted = await ensureMediaStorePermission();
      if (cancelled || !granted) return;
      const started = await startMediaStoreWatch(triggerScan);
      if (!started) return;
      if (cancelled) {
        started.stop();
        return;
      }
      watch = started;
    })();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      watch?.stop();
    };
  }, [hasLocations, scanLocations]);

  const addLocation = useCallback(
    async (location: MusicLocation) => {
      locationRevision.current += 1;
      setIsScanning(true);
      try {
        const updated = await addMusicLocation(location);
        setLocations(updated);
        const saved =
          updated.find(item => item.uri === location.uri) ?? location;
        await scanLocations([saved], 'folder-added');
        return updated;
      } finally {
        setIsScanning(false);
      }
    },
    [scanLocations],
  );

  // Inverse of scanLocations: deletes in batches and publishes state between
  // them, so the library shrinks progressively instead of all at once.
  const purgeSongs = useCallback(
    async (locationUri: string | null, source: string): Promise<Song[]> => {
      const generation = ++scanGeneration.current;
      const isCancelled = () => generation !== scanGeneration.current;
      const flusher = createProgressFlusher(() =>
        loadLibraryFromDatabase(source, () => !isCancelled()),
      );

      // Capture the playing track before its rows are deleted, so the player can
      // keep showing it until playback moves on.
      retainNowPlaying(() => true);

      setScanningAction('remove');
      setScanningLocationUri(locationUri);
      setScanningSongTitle(null);

      try {
        if (locationUri) {
          let uris: string[] | null = null;
          try {
            uris = collectAudioUris(new Directory(locationUri));
          } catch (error) {
            console.warn(
              `Could not list ${locationUri} before removal:`,
              error,
            );
          }

          if (uris) {
            for (let i = 0; i < uris.length; i += PURGE_BATCH_SIZE) {
              if (isCancelled()) return [];
              const batchUris = uris.slice(i, i + PURGE_BATCH_SIZE);
              await archiveFavoritesForSongs(
                db,
                songsRef.current.filter(song => batchUris.includes(song.uri)),
              );
              const removed = await deleteSongsByUris(db, batchUris);
              const lastTitle = removed[removed.length - 1];
              if (lastTitle) reportSong(lastTitle);
              await purgeOrphanedRows(db);
              flusher.request();
            }
          } else {
            // Folder unreadable, so fall back to the URI prefix recorded at scan time.
            const prefix = locationUri.endsWith('/')
              ? locationUri
              : `${locationUri}/`;
            await archiveFavoritesForSongs(
              db,
              songsRef.current.filter(song => song.uri.startsWith(prefix)),
            );
            await deleteSongsByUriPrefix(db, prefix);
            await purgeOrphanedRows(db);
            flusher.request();
          }
        } else {
          await archiveFavoritesForSongs(db, songsRef.current);
          while (!isCancelled()) {
            const removed = await deleteSongsBatch(db, PURGE_BATCH_SIZE);
            if (removed.length === 0) break;
            const lastTitle = removed[removed.length - 1];
            if (lastTitle) reportSong(lastTitle);
            await purgeOrphanedRows(db);
            flusher.request();
          }
        }
      } finally {
        // A superseded purge must not clear the folder the newer job announced.
        if (!isCancelled()) {
          setScanningLocationUri(null);
          setScanningSongTitle(null);
          setScanningAction('scan');
        }
      }

      if (isCancelled()) return [];
      await flusher.drain();
      if (isCancelled()) return [];
      await pruneArtwork();
      await dropRemovedLyrics();
      return loadLibraryFromDatabase(source, () => !isCancelled());
    },
    [
      db,
      loadLibraryFromDatabase,
      reportSong,
      retainNowPlaying,
      pruneArtwork,
      dropRemovedLyrics,
    ],
  );

  const removeAllMusicLocations = useCallback(async () => {
    locationRevision.current += 1;
    setIsScanning(true);
    try {
      await storage.removeItem(STORAGE_KEYS.musicLocations);
      lastScannedAt.current.clear();
      await saveMusicScanTimes(lastScannedAt.current);
      setLocations([]);
      await purgeSongs(null, 'locations-cleared');
      return [];
    } finally {
      setIsScanning(false);
    }
  }, [purgeSongs]);

  const removeLocation = useCallback(
    async (location: MusicLocation) => {
      locationRevision.current += 1;
      setIsScanning(true);
      try {
        // Purge before forgetting the folder: an interrupted removal then leaves the
        // folder saved, so the next scan rebuilds its rows instead of orphaning them.
        await purgeSongs(location.uri, 'folder-removed');
        const remaining = await removeMusicLocation(location);
        lastScannedAt.current.delete(location.uri);
        await saveMusicScanTimes(lastScannedAt.current);
        setLocations(remaining);
        return remaining;
      } finally {
        setIsScanning(false);
      }
    },
    [purgeSongs],
  );

  const reloadLibrary = useCallback(async () => {
    await loadLibraryFromDatabase('manual-reload');
  }, [loadLibraryFromDatabase]);

  const removeMissingSong = useCallback(
    async (uri: string) => {
      const nextSongs = songsRef.current.filter(song => song.uri !== uri);
      if (nextSongs.length === songsRef.current.length) return;

      const releaseIds = new Set(nextSongs.map(song => song.releaseId));
      const artistIds = new Set(nextSongs.flatMap(song => song.artistIds));
      const nextReleases = releasesRef.current.filter(release =>
        releaseIds.has(release.id),
      );
      const nextArtists = artistsRef.current.filter(artist =>
        artistIds.has(artist.id),
      );

      songsRef.current = nextSongs;
      artistsRef.current = nextArtists;
      releasesRef.current = nextReleases;
      setSongs(nextSongs);
      setArtists(nextArtists);
      setReleases(nextReleases);
      void saveLibrarySnapshot({
        songs: nextSongs,
        artists: nextArtists,
        releases: nextReleases,
      });

      try {
        await deleteSongsByUris(db, [uri]);
        await purgeOrphanedRows(db);
        await pruneArtwork();
        await dropRemovedLyrics();
      } catch (error) {
        console.warn('Could not remove missing song:', { uri, error });
      }
    },
    [db, pruneArtwork, dropRemovedLyrics],
  );

  const releaseById = useMemo(
    () => new Map(releases.map(release => [release.id, release])),
    [releases],
  );
  const artistNameById = useMemo(
    () => new Map(artists.map(artist => [artist.id, artist.name])),
    [artists],
  );

  const value = useMemo(
    () => ({
      locations,
      songs,
      artists,
      releases,
      removedNowPlaying,
      isScanning,
      scanningLocationUri,
      scanningSongTitle,
      scanningAction,
      addLocation,
      removeAllMusicLocations,
      removeLocation,
      removeMissingSong,
      refresh,
      reloadLibrary,
      releaseById,
      artistNameById,
    }),
    [
      locations,
      songs,
      artists,
      releases,
      removedNowPlaying,
      isScanning,
      scanningLocationUri,
      scanningSongTitle,
      scanningAction,
      addLocation,
      removeAllMusicLocations,
      removeLocation,
      removeMissingSong,
      refresh,
      reloadLibrary,
      releaseById,
      artistNameById,
    ],
  );

  return (
    <MusicLocationsContext.Provider value={value}>
      {children}
    </MusicLocationsContext.Provider>
  );
}
