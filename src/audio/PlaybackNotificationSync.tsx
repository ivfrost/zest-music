import { audioEngine } from '@/audio/audioEngine';
import { useAudio, useAudioActions } from '@/hooks/useAudio';
import useMusicLocations from '@/hooks/useMusicLocation';
import { buildPlaybackNotificationInfo } from '@/lib/playbackMetadata';
import { skipControls } from '@/lib/skipControls';
import { useCallback, useEffect, useRef } from 'react';
import {
  AudioManager,
  PlaybackNotificationManager,
} from 'react-native-audio-api';

const PROGRESS_UPDATE_MS = 5000;
/** A position change larger than this is a seek, not normal playback. */
const PLAYING_SEEK_THRESHOLD_SECONDS = 2;
const PAUSED_SEEK_THRESHOLD_SECONDS = 1;

const CONTROLS = [
  'play',
  'pause',
  'stop',
  'nextTrack',
  'previousTrack',
  'seekTo',
] as const;

function enablePlaybackControls(skip: ReturnType<typeof skipControls>) {
  for (const control of CONTROLS) {
    const enabled =
      control === 'nextTrack'
        ? skip.canSkipNext
        : control === 'previousTrack'
          ? skip.canSkipPrevious
          : true;
    void PlaybackNotificationManager.enableControl(control, enabled).catch(
      () => {},
    );
  }
}

/**
 * Mirrors playback state into the system media notification. It follows the
 * audio engine store directly so a notification update does not wait for React
 * to re-render the screens after a skip or a media-button press.
 */
export function PlaybackNotificationSync() {
  const { seekTo, playNext, playPrevious, togglePlayback, stopAndClearQueue } =
    useAudioActions();
  const { songs, artistNameById, releaseById, removedNowPlaying } =
    useMusicLocations();
  const { queueIndex, queueUris, repeatMode } = useAudio();
  const { canSkipNext, canSkipPrevious } = skipControls(
    queueIndex,
    queueUris.length,
    repeatMode,
  );
  const skipRef = useRef({ canSkipNext, canSkipPrevious });
  skipRef.current = { canSkipNext, canSkipPrevious };

  const libraryRef = useRef({
    songs,
    artistNameById,
    releaseById,
    removedNowPlaying,
  });
  libraryRef.current = {
    songs,
    artistNameById,
    releaseById,
    removedNowPlaying,
  };

  const wantsPlayRef = useRef(audioEngine.getSnapshot().wantsPlay);
  const togglePlaybackRef = useRef(togglePlayback);
  togglePlaybackRef.current = togglePlayback;
  const stopAndClearQueueRef = useRef(stopAndClearQueue);
  stopAndClearQueueRef.current = stopAndClearQueue;
  const seekToRef = useRef(seekTo);
  seekToRef.current = seekTo;
  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const playPreviousRef = useRef(playPrevious);
  playPreviousRef.current = playPrevious;
  const controlsApplied = useRef(false);
  const permissionRequested = useRef(false);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSentElapsed = useRef(audioEngine.getCurrentTime());
  const notificationChain = useRef<Promise<void>>(Promise.resolve());

  const enqueueNotification = useCallback(
    (task: () => Promise<void>, onError?: (error: unknown) => void) => {
      notificationChain.current = notificationChain.current
        .then(task, task)
        .catch(error => {
          onError?.(error);
        });
    },
    [],
  );

  const showCurrent = useCallback(() => {
    const snapshot = audioEngine.getSnapshot();
    const { currentUri, isPlaying, wantsPlay, duration } = snapshot;
    wantsPlayRef.current = wantsPlay;

    if (!currentUri) {
      lastSentElapsed.current = 0;
      if (progressTimer.current != null) {
        clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      // Hiding drops the controls. Reset the flag in queue order, or an update
      // queued before the hide marks them as applied again.
      enqueueNotification(() => {
        controlsApplied.current = false;
        return PlaybackNotificationManager.hide();
      });
      return;
    }

    if (!permissionRequested.current) {
      permissionRequested.current = true;
      void AudioManager.requestNotificationPermissions().catch(() => {});
    }

    const libraries = libraryRef.current;
    const currentSong =
      libraries.songs.find(song => song.uri === currentUri) ?? null;
    const release = currentSong
      ? (libraries.releaseById.get(currentSong.releaseId) ?? null)
      : null;
    const info = buildPlaybackNotificationInfo({
      currentSong,
      artistNameById: libraries.artistNameById,
      release,
      removedNowPlaying: libraries.removedNowPlaying,
      durationSeconds: duration,
      elapsedSeconds: snapshot.currentTime,
      isPlaying: wantsPlay,
    });
    lastSentElapsed.current = snapshot.currentTime;

    enqueueNotification(
      async () => {
        await PlaybackNotificationManager.show(info);
        // Some Android versions only apply control flags once a session exists.
        if (!controlsApplied.current) {
          controlsApplied.current = true;
          enablePlaybackControls(skipRef.current);
        }
      },
      error => {
        console.warn(
          '[PlaybackNotification] Could not update notification',
          error,
        );
      },
    );

    if (isPlaying) {
      if (progressTimer.current == null) {
        progressTimer.current = setInterval(() => {
          const elapsed = audioEngine.getCurrentTime();
          lastSentElapsed.current = elapsed;
          enqueueNotification(() =>
            PlaybackNotificationManager.show({ elapsedTime: elapsed }),
          );
        }, PROGRESS_UPDATE_MS);
      }
    } else if (progressTimer.current != null) {
      clearInterval(progressTimer.current);
      progressTimer.current = null;
    }
  }, [enqueueNotification]);

  useEffect(() => {
    // The engine requests audio focus when playback starts. Whichever app plays
    // next revokes a launch-time request, and the engine never re-requests it.
    AudioManager.setSystemOptions({
      ios: { category: 'playback', mode: 'default' },
    });

    enablePlaybackControls(skipRef.current);
  }, []);

  useEffect(() => {
    const interruption = AudioManager.addSystemEventListener(
      'interruption',
      event => {
        if (__DEV__) {
          console.info('[Playback] Audio interruption', event.type, {
            shouldResume: event.shouldResume,
          });
        }
        audioEngine.handleInterruption(event);
      },
    );

    const play = PlaybackNotificationManager.addEventListener(
      'playbackNotificationPlay',
      () => {
        if (!wantsPlayRef.current) void togglePlaybackRef.current();
      },
    );
    const pause = PlaybackNotificationManager.addEventListener(
      'playbackNotificationPause',
      () => {
        if (wantsPlayRef.current) void togglePlaybackRef.current();
      },
    );
    const stop = PlaybackNotificationManager.addEventListener(
      'playbackNotificationStop',
      () => {
        stopAndClearQueueRef.current();
      },
    );
    const next = PlaybackNotificationManager.addEventListener(
      'playbackNotificationNextTrack',
      () => {
        void playNextRef.current();
      },
    );
    const previous = PlaybackNotificationManager.addEventListener(
      'playbackNotificationPreviousTrack',
      () => void playPreviousRef.current(),
    );
    const seek = PlaybackNotificationManager.addEventListener(
      'playbackNotificationSeekTo',
      event => {
        // PlaybackNotification.onSeekTo updates MediaSession position natively.
        // Re-posting the notification here made the slider flicker and wait on
        // the JS bridge before it settled.
        seekToRef.current(event.value);
      },
    );

    return () => {
      interruption?.remove();
      play.remove();
      pause.remove();
      stop.remove();
      next.remove();
      previous.remove();
      seek.remove();
    };
  }, []);

  // The queue decides which skip buttons work, never the loading state.
  useEffect(() => {
    enqueueNotification(async () => {
      enablePlaybackControls({ canSkipNext, canSkipPrevious });
    });
  }, [canSkipNext, canSkipPrevious, enqueueNotification]);

  // Repaint the notification when the library metadata behind it changes.
  useEffect(() => {
    showCurrent();
  }, [songs, artistNameById, releaseById, removedNowPlaying, showCurrent]);

  // Skip, play, pause, and seeks come from the engine store. Normal position
  // ticks are ignored here because the interval above refreshes elapsed time.
  useEffect(() => {
    let lastUri: string | null | undefined;
    let lastPlaying: boolean | undefined;
    let lastWantsPlay: boolean | undefined;
    let lastDuration: number | undefined;

    const refreshIfChanged = () => {
      const snapshot = audioEngine.getSnapshot();
      wantsPlayRef.current = snapshot.wantsPlay;

      const metadataChanged =
        snapshot.currentUri !== lastUri ||
        snapshot.isPlaying !== lastPlaying ||
        snapshot.wantsPlay !== lastWantsPlay ||
        snapshot.duration !== lastDuration;
      const threshold = snapshot.isPlaying
        ? PLAYING_SEEK_THRESHOLD_SECONDS
        : PAUSED_SEEK_THRESHOLD_SECONDS;
      const positionJumped =
        snapshot.currentUri !== null &&
        Math.abs(snapshot.currentTime - lastSentElapsed.current) >= threshold;

      if (!metadataChanged && !positionJumped) return;

      lastUri = snapshot.currentUri;
      lastPlaying = snapshot.isPlaying;
      lastWantsPlay = snapshot.wantsPlay;
      lastDuration = snapshot.duration;
      showCurrent();
    };

    const initial = audioEngine.getSnapshot();
    lastUri = initial.currentUri;
    lastPlaying = initial.isPlaying;
    lastWantsPlay = initial.wantsPlay;
    lastDuration = initial.duration;
    wantsPlayRef.current = initial.wantsPlay;

    const unsubscribe = audioEngine.subscribe(refreshIfChanged);
    return () => {
      unsubscribe();
      if (progressTimer.current != null) {
        clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
    };
  }, [showCurrent]);

  return null;
}
