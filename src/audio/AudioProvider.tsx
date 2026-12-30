import { usePreferences } from '@/hooks/usePreferences';
import { buildRestoredQueue, similarHistory } from '@/lib/similarRestore';
import { nextTarget, previousTarget } from '@/lib/skipControls';
import type { QueueSnapshot, RepeatMode } from '@/types/playback';
import {
  type PropsWithChildren,
  createContext,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState } from 'react-native';
import {
  Audio,
  type AudioTagHandle,
  getAudioDuration,
} from 'react-native-audio-api';
import { maintainAudioCache } from './audioCache';
import { audioEngine } from './audioEngine';
import { emitListeningEvent } from './listeningEvents';
import {
  clearPlaybackSession,
  loadPlaybackPosition,
  loadPlaybackSession,
  normalizeOrder,
  savePlaybackPosition,
  savePlaybackSession,
} from './playbackSession';

const POSITION_SAVE_INTERVAL_MS = 5_000;
/** Tracks warmed in each direction. Forward matters more, and back covers a rewind. */
const PREFETCH_AHEAD = 3;
const PREFETCH_BEHIND = 1;
const PLAYBACK_FAILED_MESSAGE =
  'Could not play this song. It may have been moved or deleted.';

export interface PlaybackContext {
  currentRoute: string;
  label: string;
  queue: readonly string[];
}

interface PlaybackQueueState extends PlaybackContext {
  repeatMode: RepeatMode;
  hasRepeatedCurrentTrack: boolean;
  order: string[];
  currentIndex: number;
  isShuffling: boolean;
  mode: 'normal' | 'similar';
  similarSeedUri: string | null;
  /** Where turning similar songs off returns to. */
  restore: QueueSnapshot | null;
}

/** An already similar queue keeps its snapshot, so reseeding stays reversible. */
function snapshotForRestore(
  active: PlaybackQueueState | null,
): QueueSnapshot | null {
  if (!active) return null;
  if (active.mode === 'similar') return active.restore;
  const { currentRoute, label, queue, order } = active;
  const { currentIndex, isShuffling, repeatMode } = active;
  return {
    currentRoute,
    label,
    queue: [...queue],
    order: [...order],
    currentIndex,
    isShuffling,
    repeatMode,
  };
}

export type PlaybackError = {
  id: number;
  uri: string | null;
  message: string;
};

interface AudioReactContextValue {
  currentUri: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  durationSeconds: number;
  playbackError: PlaybackError | null;
  clearPlaybackError: () => void;
  seekTo: (seconds: number) => void;
  playTrack: (
    uri: string,
    context: PlaybackContext,
    options?: { shuffle?: boolean; startAtSeconds?: number },
  ) => Promise<void>;
  playPrevious: (options?: {
    restartCurrent?: boolean;
  }) => Promise<void>;
  playNext: () => Promise<void>;
  queueUris: readonly string[];
  /** Upcoming songs of the queue that similar mode replaced. */
  pausedUris: readonly string[];
  queueIndex: number;
  queueLabel: string;
  /** Route of the screen that started the queue. */
  queueRoute: string;
  isSimilarQueue: boolean;
  similarSeedUri: string | null;
  playQueueTrackAt: (
    index: number,
    options?: { skip?: boolean },
  ) => Promise<void>;
  isShuffling: boolean;
  repeatMode: RepeatMode;
  toggleShuffle: () => void;
  toggleLoop: () => void;
  togglePlayback: () => Promise<void>;
  pause: () => void;
  stopAndClearQueue: () => void;
  /** Appends a track after everything still queued. */
  queueEnqueue: (uri: string, currentRoute?: string) => void;
  /** Inserts a track directly after the current one. */
  queuePlayNext: (uri: string, currentRoute?: string) => void;
  /** Inserts a track after the current one and starts it immediately. */
  queuePlayNow: (uri: string, currentRoute?: string) => void;
}

/**
 * Stable playback actions, split from playback state so screens that only
 * trigger playback (Songs, Artists, Search, playlist detail) do not re-render
 * on every track change.
 */
export type PlayQueueSnapshot = {
  currentUri: string | null;
  order: readonly string[];
  currentIndex: number;
  isSimilar: boolean;
};

export interface AudioActionsContextValue {
  clearPlaybackError: () => void;
  seekTo: (seconds: number) => void;
  playTrack: (
    uri: string,
    context: PlaybackContext,
    options?: { shuffle?: boolean; startAtSeconds?: number },
  ) => Promise<void>;
  playPrevious: (options?: {
    restartCurrent?: boolean;
  }) => Promise<void>;
  playNext: () => Promise<void>;
  playQueueTrackAt: (
    index: number,
    options?: { skip?: boolean },
  ) => Promise<void>;
  /** The queue as it is now, for callers that must not re-render on changes. */
  getQueueSnapshot: () => PlayQueueSnapshot;
  toggleShuffle: () => void;
  toggleLoop: () => void;
  togglePlayback: () => Promise<void>;
  pause: () => void;
  stopAndClearQueue: () => void;
  queueEnqueue: (uri: string, currentRoute?: string) => void;
  queuePlayNext: (uri: string, currentRoute?: string) => void;
  queuePlayNow: (uri: string, currentRoute?: string) => void;
  playSimilarQueue: (
    seedUri: string,
    upcomingUris: readonly string[],
    label?: string,
  ) => Promise<void>;
  replaceUpcomingWithSimilar: (
    upcomingUris: readonly string[],
    label?: string,
  ) => void;
  appendSimilarUris: (uris: readonly string[]) => void;
  resetSimilarQueueState: () => void;
  stopSimilarQueue: () => void;
}

/** Playback position, split out so its cadence does not re-render every consumer. */
export interface AudioProgress {
  positionSeconds: number;
}

export const AudioReactContext = createContext<AudioReactContextValue | null>(
  null,
);

export const AudioActionsContext =
  createContext<AudioActionsContextValue | null>(null);

export const AudioProgressContext = createContext<AudioProgress | null>(null);

const EMPTY_URIS: readonly string[] = [];

function shuffledCopy(items: readonly string[]): string[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ];
  }
  return shuffled;
}

/** Native Audio element output, routed through the engine's equalizer. */
const StreamingAudio = memo(function StreamingAudio({
  onEnded,
  onPlaybackError,
}: {
  onEnded: () => void;
  onPlaybackError: () => void;
}) {
  const sourceInfo = useSyncExternalStore(
    audioEngine.subscribe,
    audioEngine.getSource,
  );
  const sourceUri = sourceInfo?.uri ?? null;
  const handleRef = useRef<AudioTagHandle>(null);

  const source = useMemo(
    () => (sourceUri ? { uri: sourceUri } : null),
    [sourceUri],
  );

  useEffect(() => {
    if (!sourceUri) return;

    const knownDuration = audioEngine.getKnownDuration(sourceUri);
    if (knownDuration != null && knownDuration > 0) {
      audioEngine.handleDurationChange(sourceUri, knownDuration);
      return;
    }

    let cancelled = false;
    void getAudioDuration(sourceUri)
      .then(duration => {
        if (!cancelled) audioEngine.handleDurationChange(sourceUri, duration);
      })
      .catch(error => {
        console.warn('[Audio] Could not determine track duration', {
          sourceUri,
          error,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [sourceUri]);

  const handleLoaded = useCallback(() => {
    audioEngine.handleLoaded(handleRef.current);
  }, []);

  const handlePlay = useCallback(() => audioEngine.handlePlayState(true), []);
  const handlePause = useCallback(() => audioEngine.handlePlayState(false), []);
  const handleWaiting = useCallback(() => audioEngine.handleLoading(true), []);
  const handlePlaying = useCallback(() => audioEngine.handleLoading(false), []);
  const handleError = useCallback(
    (error: Error) => {
      audioEngine.handleError(error);
      onPlaybackError();
    },
    [onPlaybackError],
  );

  if (!source) return null;

  return (
    <Audio
      key={sourceInfo ? `${sourceInfo.uri}:${sourceInfo.generation}` : 'none'}
      ref={handleRef}
      source={source}
      context={audioEngine.audioContext}
      onLoad={handleLoaded}
      onPlay={handlePlay}
      onPause={handlePause}
      onEnded={onEnded}
      onPositionChange={seconds =>
        audioEngine.handlePositionChange(
          sourceInfo?.uri ?? null,
          sourceInfo?.generation ?? 0,
          seconds,
        )
      }
      onWaiting={handleWaiting}
      onPlaying={handlePlaying}
      onError={handleError}
    />
  );
});

export function AudioProvider({ children }: PropsWithChildren) {
  const { preferences } = usePreferences();
  const playback = useSyncExternalStore(
    audioEngine.subscribe,
    audioEngine.getSnapshot,
  );
  const { currentUri, isLoading, duration, currentTime } = playback;
  // Controls follow the intent, so they hold still while a track loads.
  const isPlaying = playback.wantsPlay;
  const playbackQueue = useRef<PlaybackQueueState | null>(null);
  const [queueVersion, setQueueVersion] = useState(0);
  const [isShuffling, setIsShuffling] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isRestoring, setIsRestoring] = useState(true);
  const [playbackError, setPlaybackError] = useState<PlaybackError | null>(
    null,
  );
  const playbackErrorId = useRef(0);
  const reportPlaybackError = useCallback(
    (uri: string | null, message = PLAYBACK_FAILED_MESSAGE) => {
      playbackErrorId.current += 1;
      setPlaybackError({ id: playbackErrorId.current, uri, message });
    },
    [],
  );
  const clearPlaybackError = useCallback(() => setPlaybackError(null), []);
  const restoreAborted = useRef(false);
  /** Invalidates an in-flight prefetch window when the queue moves on. */
  const prefetchGeneration = useRef(0);
  const prefetchedUriRef = useRef<string | null>(null);
  const lastSavedPosition = useRef({
    uri: null as string | null,
    seconds: 0,
    at: 0,
  });

  const persistSession = useCallback((next: PlaybackQueueState | null) => {
    if (!next) {
      void clearPlaybackSession();
      return;
    }
    void savePlaybackSession({
      currentRoute: next.currentRoute,
      label: next.label,
      queue: [...next.queue],
      order: [...next.order],
      currentIndex: next.currentIndex,
      repeatMode: next.repeatMode,
      isShuffling: next.isShuffling,
      mode: next.mode,
      similarSeedUri: next.similarSeedUri,
      restore: next.restore,
    });
  }, []);

  const commitQueue = useCallback(
    (next: PlaybackQueueState | null) => {
      restoreAborted.current = true;
      playbackQueue.current = next;
      setQueueVersion(version => version + 1);
      setIsShuffling(next?.isShuffling ?? false);
      setRepeatMode(next?.repeatMode ?? 'off');
      persistSession(next);
    },
    [persistSession],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const [session, position] = await Promise.all([
          loadPlaybackSession(),
          loadPlaybackPosition(),
        ]);

        if (cancelled || restoreAborted.current || !session) return;

        const savedUri = session.order[session.currentIndex];
        if (!savedUri) return;

        const { order, currentIndex, fallback } = normalizeOrder(
          session.queue,
          session.order,
          session.currentIndex,
          savedUri,
        );
        const uri = order[currentIndex];
        if (!uri) return;

        // A fallback order means the saved queue changed, so shuffle is dropped.
        const isShuffling = fallback ? false : session.isShuffling;

        playbackQueue.current = {
          currentRoute: session.currentRoute,
          label: session.label,
          queue: session.queue,
          order,
          currentIndex,
          repeatMode: session.repeatMode,
          isShuffling,
          hasRepeatedCurrentTrack: false,
          mode: fallback ? 'normal' : session.mode,
          similarSeedUri: fallback ? null : session.similarSeedUri,
          restore: fallback ? null : session.restore,
        };
        setQueueVersion(version => version + 1);
        setIsShuffling(isShuffling);
        setRepeatMode(session.repeatMode);

        // Never autoplay on cold start.
        await audioEngine.load(uri, {
          autoplay: false,
          startAtSeconds: position?.uri === uri ? position.positionSeconds : 0,
        });
      } catch (error) {
        if (cancelled || restoreAborted.current) return;

        console.warn('[Audio] Could not restore playback session', error);
        playbackQueue.current = null;
        await clearPlaybackSession();
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Warms the cache for the tracks a skip is most likely to reach. One track was
   * not enough: skipping twice outran the prefetch and every second skip paid the
   * full SAF copy.
   */
  const prefetchUpcoming = useCallback(() => {
    const activeQueue = playbackQueue.current;
    if (!activeQueue || activeQueue.order.length === 0) return;

    const total = activeQueue.order.length;
    const currentUri = audioEngine.getSnapshot().currentUri;
    const generation = ++prefetchGeneration.current;
    const uris: string[] = [];

    const collect = (direction: 1 | -1, count: number) => {
      for (let step = 1; step <= count; step += 1) {
        const raw = activeQueue.currentIndex + direction * step;
        if ((raw < 0 || raw >= total) && activeQueue.repeatMode !== 'all') {
          break;
        }

        const index = ((raw % total) + total) % total;
        const uri = activeQueue.order[index];
        if (!uri || uri === currentUri || uris.includes(uri)) continue;
        uris.push(uri);
      }
    };

    collect(1, PREFETCH_AHEAD);
    collect(-1, PREFETCH_BEHIND);

    void Promise.all(
      uris.map(async uri => {
        if (prefetchGeneration.current !== generation) return;
        await audioEngine.prefetch(uri);
      }),
    );
  }, []);

  // Warm neighbors as soon as a track becomes current, including a restored
  // session and a rapid swipe that lands while the previous source resolves.
  useEffect(() => {
    if (!currentUri || prefetchedUriRef.current === currentUri) return;
    prefetchedUriRef.current = currentUri;
    prefetchUpcoming();
  }, [currentUri, prefetchUpcoming]);

  /**
   * Loads the next playable queue entry, silently skipping entries whose source
   * file vanished (for example after its folder was removed from the library).
   */
  const playFromIndex = useCallback(
    async (start: number, attempts: number): Promise<boolean> => {
      const activeQueue = playbackQueue.current;
      if (!activeQueue || activeQueue.order.length === 0) return false;

      const total = activeQueue.order.length;
      for (let offset = 0; offset < attempts; offset += 1) {
        const index = (start + offset) % total;
        const uri = activeQueue.order[index];
        if (!uri) continue;

        try {
          await audioEngine.load(uri, { announce: false });
        } catch (error) {
          if (__DEV__)
            console.warn('[Audio] Skipping unavailable track', { uri, error });
          continue;
        }

        if (index !== activeQueue.currentIndex) {
          commitQueue({ ...activeQueue, currentIndex: index });
        }
        prefetchUpcoming();
        return true;
      }
      return false;
    },
    [commitQueue, prefetchUpcoming],
  );

  /**
   * Plays what follows an ended track, skipping ahead if it is gone. A repeat of
   * the same track rebuilds only the native source node, not the resolved path.
   */
  const advanceAfterEnd = useCallback(
    async (nextUri: string, queueAfterCommit: PlaybackQueueState) => {
      if (nextUri === audioEngine.getSnapshot().currentUri) {
        if (audioEngine.replay()) {
          prefetchUpcoming();
          return;
        }
      }

      try {
        await audioEngine.load(nextUri);
        prefetchUpcoming();
        return;
      } catch (error) {
        // The track's folder may have been removed while it was queued.
        if (__DEV__)
          console.warn('[Audio] Queued track is gone, skipping ahead', {
            uri: nextUri,
            error,
          });
      }

      const wrap = queueAfterCommit.repeatMode === 'all';
      const remaining = wrap
        ? queueAfterCommit.order.length - 1
        : queueAfterCommit.order.length - queueAfterCommit.currentIndex - 1;
      const played = await playFromIndex(
        queueAfterCommit.currentIndex + 1,
        remaining,
      );
      if (!played) {
        reportPlaybackError(nextUri, PLAYBACK_FAILED_MESSAGE);
        audioEngine.endQueue();
        commitQueue(null);
      }
    },
    [commitQueue, playFromIndex, prefetchUpcoming, reportPlaybackError],
  );

  const handleStreamingError = useCallback(() => {
    emitListeningEvent('error');
    reportPlaybackError(
      null,
      'Playback stopped because the file could not be read.',
    );
  }, [reportPlaybackError]);

  const handleTrackEnded = useCallback(() => {
    if (!audioEngine.handleEnded()) return;
    emitListeningEvent('naturalEnd');

    const activeQueue = playbackQueue.current;
    if (!activeQueue) {
      audioEngine.endQueue();
      return;
    }

    if (
      activeQueue.repeatMode === 'one' &&
      !activeQueue.hasRepeatedCurrentTrack
    ) {
      const currentUri =
        activeQueue.order[activeQueue.currentIndex] ??
        audioEngine.getSnapshot().currentUri;
      if (currentUri) {
        const queueAfterCommit = {
          ...activeQueue,
          hasRepeatedCurrentTrack: true,
        };
        commitQueue(queueAfterCommit);
        void advanceAfterEnd(currentUri, queueAfterCommit);
        return;
      }
    }

    const repeatMode =
      activeQueue.repeatMode === 'one' ? 'off' : activeQueue.repeatMode;
    const nextIndex = activeQueue.currentIndex + 1;
    const resolvedNextIndex =
      nextIndex < activeQueue.order.length
        ? nextIndex
        : repeatMode === 'all'
          ? 0
          : -1;
    const nextUri = activeQueue.order[resolvedNextIndex];
    if (!nextUri) {
      audioEngine.endQueue();
      commitQueue(null);
      return;
    }

    const queueAfterCommit = {
      ...activeQueue,
      currentIndex: resolvedNextIndex,
      repeatMode,
      hasRepeatedCurrentTrack: false,
    };
    commitQueue(queueAfterCommit);
    void advanceAfterEnd(nextUri, queueAfterCommit);
  }, [advanceAfterEnd, commitQueue]);

  useEffect(() => {
    // Defer the synchronous directory scan until after the first render.
    const timer = setTimeout(() => {
      void maintainAudioCache();
    }, 1_000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const { currentUri, currentTime, isPlaying } = playback;
    if (!currentUri || isRestoring) return;

    const last = lastSavedPosition.current;
    const now = Date.now();
    const trackChanged = last.uri !== currentUri;
    const pausedAfterProgress =
      !isPlaying && Math.abs(currentTime - last.seconds) >= 0.25;

    if (
      !trackChanged &&
      !pausedAfterProgress &&
      now - last.at < POSITION_SAVE_INTERVAL_MS
    ) {
      return;
    }

    lastSavedPosition.current = {
      uri: currentUri,
      seconds: currentTime,
      at: now,
    };
    void savePlaybackPosition(currentUri, currentTime);
  }, [playback, isRestoring]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'background' && state !== 'inactive') return;

      // The queue is still null while restoring, so this would erase it.
      if (isRestoring) return;

      const snapshot = audioEngine.getSnapshot();
      if (snapshot.currentUri) {
        void savePlaybackPosition(snapshot.currentUri, snapshot.currentTime);
      }
      persistSession(playbackQueue.current);
    });

    return () => subscription.remove();
  }, [persistSession, isRestoring]);

  // Latest values for the stable playTrack action; reading them through refs
  // keeps its identity fixed across playback state changes.
  const currentUriRef = useRef(currentUri);
  currentUriRef.current = currentUri;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const tapBehaviorRef = useRef(preferences.currentPlayingTapBehavior);
  tapBehaviorRef.current = preferences.currentPlayingTapBehavior;

  const playTrack = useCallback(
    async (
      uri: string,
      context: PlaybackContext,
      options?: { shuffle?: boolean; startAtSeconds?: number },
    ) => {
      const startAtSeconds = options?.startAtSeconds;
      const requestedQueue = context.queue.includes(uri)
        ? context.queue
        : [uri];
      const currentIndex = requestedQueue.indexOf(uri);
      const queue = requestedQueue.slice(currentIndex);
      const order = options?.shuffle ? shuffledCopy(queue) : [...queue];
      const firstUri = order[0] ?? uri;
      commitQueue({
        currentRoute: context.currentRoute,
        label: context.label,
        queue,
        repeatMode: 'off',
        hasRepeatedCurrentTrack: false,
        order,
        currentIndex: 0,
        isShuffling: options?.shuffle === true,
        mode: 'normal',
        similarSeedUri: null,
        restore: null,
      });

      try {
        // A chosen position overrides the tap behavior of the current song.
        if (startAtSeconds !== undefined) {
          const { sourceUri, isLoading } = audioEngine.getSnapshot();
          if (currentUriRef.current === firstUri && sourceUri && !isLoading) {
            audioEngine.seekTo(startAtSeconds);
            await audioEngine.play();
            return;
          }
        } else if (currentUriRef.current === firstUri) {
          if (!isPlayingRef.current) {
            // A row tap starts this song. The player controls still resume
            // from the restored position.
            await audioEngine.startOver();
            return;
          }

          switch (tapBehaviorRef.current) {
            case 'pause':
              audioEngine.pause();
              break;
            case 'start-over':
              await audioEngine.startOver();
              break;
            case 'none':
              break;
          }
          return;
        }

        if (currentUriRef.current && currentUriRef.current !== firstUri) {
          emitListeningEvent('userTrackChange');
        }
        audioEngine.stop();
        await audioEngine.load(firstUri, { startAtSeconds });
        prefetchUpcoming();
      } catch (error) {
        console.error('[Audio] Failed to play track', { uri, error });
        reportPlaybackError(uri, PLAYBACK_FAILED_MESSAGE);
        commitQueue(null);
      }
    },
    [commitQueue, prefetchUpcoming, reportPlaybackError],
  );

  const playQueueTrackAt = useCallback(
    async (index: number, { skip = true }: { skip?: boolean } = {}) => {
      const activeQueue = playbackQueue.current;
      const uri = activeQueue?.order[index];
      if (!activeQueue || !uri) return;

      const playingUri = audioEngine.getSnapshot().currentUri;
      if (playingUri && playingUri !== uri) {
        emitListeningEvent('userTrackChange');
      }

      const repeatMode =
        activeQueue.repeatMode === 'one' ? 'off' : activeQueue.repeatMode;
      commitQueue({
        ...activeQueue,
        currentIndex: index,
        repeatMode,
        hasRepeatedCurrentTrack: false,
      });
      try {
        await audioEngine.load(uri, { skip });
        prefetchUpcoming();
      } catch (error) {
        console.error('[Audio] Could not play queued track', {
          currentRoute: activeQueue.currentRoute,
          uri,
          error,
        });
        reportPlaybackError(uri, PLAYBACK_FAILED_MESSAGE);
      }
    },
    [commitQueue, prefetchUpcoming, reportPlaybackError],
  );

  /**
   * Adds a track to the active queue without interrupting playback. `next`
   * lands after the current track. `end` lands after everything queued. A
   * track already in that slot is not duplicated. `queue` and `order` are
   * spliced together because restore requires permutations and un-shuffling
   * rebuilds `order` from `queue`.
   */
  const insertIntoQueue = useCallback(
    (uri: string, position: 'next' | 'end', currentRoute = '') => {
      const activeQueue = playbackQueue.current;

      if (!activeQueue) {
        // Nothing is playing, so there is nothing to insert after: start it.
        commitQueue({
          currentRoute,
          label: '',
          queue: [uri],
          order: [uri],
          currentIndex: 0,
          repeatMode: 'off',
          isShuffling: false,
          hasRepeatedCurrentTrack: false,
          mode: 'normal',
          similarSeedUri: null,
          restore: null,
        });
        void audioEngine.load(uri).catch(error => {
          console.error('[Audio] Failed to play inserted track', {
            uri,
            error,
          });
          reportPlaybackError(uri, PLAYBACK_FAILED_MESSAGE);
        });
        return;
      }

      if (position === 'end') {
        // The track is already the tail of the play order.
        if (activeQueue.order[activeQueue.order.length - 1] === uri) return;

        commitQueue({
          ...activeQueue,
          queue: [...activeQueue.queue, uri],
          order: [...activeQueue.order, uri],
        });
        prefetchUpcoming();
        return;
      }

      // "Next" is the slot after the currently playing track in the play
      // order. Both arrays get it there: insertion does not depend on shuffle.
      const at = activeQueue.currentIndex + 1;
      // Already queued next. Play Now still starts it from the caller.
      if (activeQueue.order[at] === uri) return;

      const order = [
        ...activeQueue.order.slice(0, at),
        uri,
        ...activeQueue.order.slice(at),
      ];
      const queue = [
        ...activeQueue.queue.slice(0, at),
        uri,
        ...activeQueue.queue.slice(at),
      ];

      commitQueue({ ...activeQueue, queue, order });
      prefetchUpcoming();
    },
    [commitQueue, prefetchUpcoming, reportPlaybackError],
  );

  const getQueueSnapshot = useCallback(
    (): PlayQueueSnapshot => ({
      currentUri: audioEngine.getSnapshot().currentUri,
      order: playbackQueue.current?.order ?? EMPTY_URIS,
      currentIndex: playbackQueue.current?.currentIndex ?? -1,
      isSimilar: playbackQueue.current?.mode === 'similar',
    }),
    [],
  );

  const playPrevious = useCallback(
    async (options?: { restartCurrent?: boolean }) => {
      const restartCurrent = options?.restartCurrent ?? true;
      // Read on every call: each tap moves the queue before the next one.
      const target = previousTarget(
        playbackQueue.current?.currentIndex ?? -1,
        restartCurrent ? audioEngine.getHeardSeconds() : 0,
      );
      if (target === null) {
        await audioEngine.startOver();
        return;
      }

      await playQueueTrackAt(target);
    },
    [playQueueTrackAt],
  );

  const playNext = useCallback(async () => {
    const activeQueue = playbackQueue.current;
    if (!activeQueue) return;

    const target = nextTarget(
      activeQueue.currentIndex,
      activeQueue.order.length,
      activeQueue.repeatMode,
    );
    if (target !== null) await playQueueTrackAt(target);
  }, [playQueueTrackAt]);

  const toggleShuffle = useCallback(() => {
    const activeQueue = playbackQueue.current;
    if (!activeQueue) return;

    const currentUri = activeQueue.order[activeQueue.currentIndex];
    if (!currentUri) return;
    const originalIndex = activeQueue.queue.indexOf(currentUri);
    if (originalIndex < 0) return;
    if (activeQueue.isShuffling) {
      commitQueue({
        ...activeQueue,
        order: [...activeQueue.queue],
        currentIndex: Math.max(0, originalIndex),
        isShuffling: false,
      });
      return;
    }

    const currentIndex = Math.max(0, originalIndex);
    const order = [
      ...activeQueue.queue.slice(0, currentIndex),
      currentUri,
      ...shuffledCopy(activeQueue.queue.slice(currentIndex + 1)),
    ];
    commitQueue({
      ...activeQueue,
      order,
      currentIndex,
      isShuffling: true,
    });
  }, [commitQueue]);

  const toggleLoop = useCallback(() => {
    const activeQueue = playbackQueue.current;
    if (!activeQueue) return;

    const nextRepeatMode: RepeatMode =
      activeQueue.repeatMode === 'off'
        ? 'one'
        : activeQueue.repeatMode === 'one'
          ? 'all'
          : 'off';
    commitQueue({
      ...activeQueue,
      repeatMode: nextRepeatMode,
      hasRepeatedCurrentTrack: false,
    });
  }, [commitQueue]);

  const togglePlayback = useCallback(async () => {
    await audioEngine.togglePlayback();
  }, []);

  const pause = useCallback(() => {
    audioEngine.pause();
  }, []);

  const queueEnqueue = useCallback(
    (uri: string, currentRoute = '') => {
      insertIntoQueue(uri, 'end', currentRoute);
    },
    [insertIntoQueue],
  );

  const queuePlayNext = useCallback(
    (uri: string, currentRoute = '') => {
      insertIntoQueue(uri, 'next', currentRoute);
    },
    [insertIntoQueue],
  );

  const queuePlayNow = useCallback(
    (uri: string, currentRoute = '') => {
      const activeQueue = playbackQueue.current;
      insertIntoQueue(uri, 'next', currentRoute);
      // With no active queue, insertIntoQueue already started the track.
      if (activeQueue) {
        void playQueueTrackAt(activeQueue.currentIndex + 1);
      }
    },
    [insertIntoQueue, playQueueTrackAt],
  );

  const playSimilarQueue = useCallback(
    async (
      seedUri: string,
      upcomingUris: readonly string[],
      label = 'Similar songs',
    ) => {
      const upcoming = [...new Set(upcomingUris)].filter(
        uri => uri !== seedUri,
      );
      const queue = [seedUri, ...upcoming];
      commitQueue({
        currentRoute: '',
        label,
        queue,
        order: [...queue],
        currentIndex: 0,
        repeatMode: 'off',
        isShuffling: false,
        hasRepeatedCurrentTrack: false,
        mode: 'similar',
        similarSeedUri: seedUri,
        restore: snapshotForRestore(playbackQueue.current),
      });
      try {
        if (currentUriRef.current === seedUri) {
          // Seeded from the current track: do not restart it.
          return;
        }
        if (currentUriRef.current && currentUriRef.current !== seedUri) {
          emitListeningEvent('userTrackChange');
        }
        audioEngine.stop();
        await audioEngine.load(seedUri);
        prefetchUpcoming();
      } catch (error) {
        console.error('[Audio] Failed to start similar queue', {
          seedUri,
          error,
        });
        reportPlaybackError(seedUri, PLAYBACK_FAILED_MESSAGE);
        commitQueue(null);
      }
    },
    [commitQueue, prefetchUpcoming, reportPlaybackError],
  );

  const replaceUpcomingWithSimilar = useCallback(
    (upcomingUris: readonly string[], label?: string) => {
      const activeQueue = playbackQueue.current;
      if (!activeQueue) return;
      const currentUri = activeQueue.order[activeQueue.currentIndex];
      if (!currentUri) return;

      const keptOrder = similarHistory(
        activeQueue.order,
        activeQueue.currentIndex,
        activeQueue.mode === 'similar',
      );
      const keptSet = new Set(keptOrder);
      const cleaned = [...new Set(upcomingUris)].filter(
        uri => !keptSet.has(uri),
      );
      const nextOrder = [...keptOrder, ...cleaned];
      const nextLabel = label ?? activeQueue.label;
      const changed =
        activeQueue.order.length !== nextOrder.length ||
        activeQueue.order.some((uri, index) => uri !== nextOrder[index]) ||
        activeQueue.mode !== 'similar' ||
        activeQueue.similarSeedUri !== currentUri ||
        activeQueue.label !== nextLabel;
      if (!changed) return;

      commitQueue({
        ...activeQueue,
        label: nextLabel,
        queue: nextOrder,
        order: nextOrder,
        currentIndex: keptOrder.length - 1,
        isShuffling: false,
        hasRepeatedCurrentTrack: false,
        mode: 'similar',
        similarSeedUri: currentUri,
        restore: snapshotForRestore(activeQueue),
      });
      prefetchUpcoming();
    },
    [commitQueue, prefetchUpcoming],
  );

  const appendSimilarUris = useCallback(
    (uris: readonly string[]) => {
      const activeQueue = playbackQueue.current;
      if (!activeQueue) return;
      const existing = new Set(activeQueue.order);
      const additions = [...new Set(uris)].filter(uri => !existing.has(uri));
      if (additions.length === 0) return;
      commitQueue({
        ...activeQueue,
        queue: [...activeQueue.queue, ...additions],
        order: [...activeQueue.order, ...additions],
      });
      prefetchUpcoming();
    },
    [commitQueue, prefetchUpcoming],
  );

  const resetSimilarQueueState = useCallback(() => {
    const activeQueue = playbackQueue.current;
    if (!activeQueue || activeQueue.mode !== 'similar') return;
    commitQueue({
      ...activeQueue,
      mode: 'normal',
      similarSeedUri: null,
      restore: null,
    });
  }, [commitQueue]);

  const stopSimilarQueue = useCallback(() => {
    const activeQueue = playbackQueue.current;
    if (!activeQueue || activeQueue.mode !== 'similar') return;
    commitQueue({
      ...activeQueue,
      ...buildRestoredQueue(activeQueue.restore, activeQueue),
      hasRepeatedCurrentTrack: false,
      mode: 'normal',
      similarSeedUri: null,
      restore: null,
    });
    prefetchUpcoming();
  }, [commitQueue, prefetchUpcoming]);

  const stopAndClearQueue = useCallback(() => {
    prefetchGeneration.current += 1;
    lastSavedPosition.current = { uri: null, seconds: 0, at: 0 };
    emitListeningEvent('stop');
    audioEngine.stop();
    commitQueue(null);
  }, [commitQueue]);

  const queueUris = playbackQueue.current?.order ?? EMPTY_URIS;
  const queueIndex = playbackQueue.current?.currentIndex ?? -1;
  const queueLabel = playbackQueue.current?.label ?? '';
  const isSimilarQueue = playbackQueue.current?.mode === 'similar';
  const similarSeedUri = playbackQueue.current?.similarSeedUri ?? null;
  const activeQueue = playbackQueue.current;
  /** What turning similar songs off would put after the current song. */
  const pausedUris = useMemo(() => {
    if (activeQueue?.mode !== 'similar' || !activeQueue.restore) {
      return EMPTY_URIS;
    }
    const restored = buildRestoredQueue(activeQueue.restore, activeQueue);
    return restored.order.slice(restored.currentIndex + 1);
  }, [activeQueue]);

  const contextValue = useMemo<AudioReactContextValue>(
    () => ({
      currentUri,
      isPlaying,
      isLoading,
      durationSeconds: duration,
      playbackError,
      clearPlaybackError,
      seekTo: audioEngine.seekTo,
      playTrack,
      playPrevious,
      playNext,
      queueUris,
      queueIndex,
      queueLabel,
      queueRoute: playbackQueue.current?.currentRoute ?? '',
      isSimilarQueue,
      similarSeedUri,
      pausedUris,
      playQueueTrackAt,
      queueEnqueue,
      queuePlayNext,
      queuePlayNow,
      isShuffling,
      repeatMode,
      toggleShuffle,
      toggleLoop,
      togglePlayback,
      pause,
      stopAndClearQueue,
    }),
    // queueVersion forces a re-derive when a commit leaves the flags unchanged.
    [
      currentUri,
      isPlaying,
      isLoading,
      duration,
      playbackError,
      clearPlaybackError,
      playTrack,
      playPrevious,
      playNext,
      queueUris,
      queueIndex,
      queueLabel,
      isSimilarQueue,
      similarSeedUri,
      pausedUris,
      playQueueTrackAt,
      queueEnqueue,
      queuePlayNext,
      queuePlayNow,
      isShuffling,
      repeatMode,
      toggleShuffle,
      toggleLoop,
      togglePlayback,
      pause,
      stopAndClearQueue,
      queueVersion,
    ],
  );

  const actionsValue = useMemo<AudioActionsContextValue>(
    () => ({
      clearPlaybackError,
      seekTo: audioEngine.seekTo,
      playTrack,
      playPrevious,
      playNext,
      playQueueTrackAt,
      toggleShuffle,
      toggleLoop,
      togglePlayback,
      pause,
      stopAndClearQueue,
      queueEnqueue,
      queuePlayNext,
      queuePlayNow,
      playSimilarQueue,
      replaceUpcomingWithSimilar,
      appendSimilarUris,
      resetSimilarQueueState,
      stopSimilarQueue,
      getQueueSnapshot,
    }),
    [
      getQueueSnapshot,
      clearPlaybackError,
      playTrack,
      playPrevious,
      playNext,
      playQueueTrackAt,
      toggleShuffle,
      toggleLoop,
      togglePlayback,
      pause,
      stopAndClearQueue,
      queueEnqueue,
      queuePlayNext,
      queuePlayNow,
      playSimilarQueue,
      replaceUpcomingWithSimilar,
      appendSimilarUris,
      resetSimilarQueueState,
      stopSimilarQueue,
    ],
  );

  const progressValue = useMemo<AudioProgress>(
    () => ({ positionSeconds: currentTime }),
    [currentTime],
  );

  return (
    <AudioReactContext.Provider value={contextValue}>
      <AudioActionsContext.Provider value={actionsValue}>
        <AudioProgressContext.Provider value={progressValue}>
          <StreamingAudio
            onEnded={handleTrackEnded}
            onPlaybackError={handleStreamingError}
          />
          {children}
        </AudioProgressContext.Provider>
      </AudioActionsContext.Provider>
    </AudioReactContext.Provider>
  );
}
