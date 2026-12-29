import { useCallback, useEffect, useRef } from 'react';
import {
  AudioManager,
  PlaybackNotificationManager,
} from 'react-native-audio-api';
import { audioEngine } from '@/audio/audioEngine';
import { getSongDisplayInfo } from '@/audio/trackHelpers';
import { useAudioActions } from '@/hooks/useAudio';
import useMusicLocations from '@/hooks/useMusicLocation';

const PROGRESS_UPDATE_MS = 5000;

const CONTROLS = [
  'play',
  'pause',
  'stop',
  'nextTrack',
  'previousTrack',
  'seekTo',
] as const;

function enablePlaybackControls() {
  for (const control of CONTROLS) {
    void PlaybackNotificationManager.enableControl(control, true).catch(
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
  const { seekTo, playNext, playPrevious, togglePlayback } = useAudioActions();
  const { songs, artistNameById, releaseById, removedNowPlaying } =
    useMusicLocations();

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

  const isPlayingRef = useRef(audioEngine.getSnapshot().isPlaying);
  const togglePlaybackRef = useRef(togglePlayback);
  togglePlaybackRef.current = togglePlayback;
  const seekToRef = useRef(seekTo);
  seekToRef.current = seekTo;
  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const playPreviousRef = useRef(playPrevious);
  playPreviousRef.current = playPrevious;
  const wasPlayingBeforeInterruption = useRef(false);
  const controlsApplied = useRef(false);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const showCurrent = useCallback(() => {
    const snapshot = audioEngine.getSnapshot();
    const { currentUri, isPlaying, duration } = snapshot;
    isPlayingRef.current = isPlaying;

    if (!currentUri) {
      controlsApplied.current = false;
      if (progressTimer.current != null) {
        clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
      void PlaybackNotificationManager.hide().catch(() => {});
      return;
    }

    const libraries = libraryRef.current;
    const currentSong =
      libraries.songs.find(song => song.uri === currentUri) ?? null;
    const release = currentSong
      ? (libraries.releaseById.get(currentSong.releaseId) ?? null)
      : null;
    const display = currentSong
      ? getSongDisplayInfo(currentSong, libraries.artistNameById)
      : null;
    const removed = libraries.removedNowPlaying;

    void PlaybackNotificationManager.show({
      title: removed?.title ?? display?.title ?? 'Unknown track',
      artist: removed?.artist ?? display?.artist ?? 'Unknown Artist',
      album: removed?.album ?? release?.title,
      artwork: removed?.artworkUri ?? release?.artworkUri ?? undefined,
      duration,
      elapsedTime: snapshot.currentTime,
      state: isPlaying ? 'playing' : 'paused',
    })
      .then(() => {
        // Some Android versions only apply control flags once a session exists.
        if (!controlsApplied.current) {
          controlsApplied.current = true;
          enablePlaybackControls();
        }
      })
      .catch(error => {
        console.warn(
          '[PlaybackNotification] Could not update notification',
          error,
        );
      });

    if (isPlaying) {
      if (progressTimer.current == null) {
        progressTimer.current = setInterval(() => {
          void PlaybackNotificationManager.show({
            elapsedTime: audioEngine.getCurrentTime(),
          }).catch(() => {});
        }, PROGRESS_UPDATE_MS);
      }
    } else if (progressTimer.current != null) {
      clearInterval(progressTimer.current);
      progressTimer.current = null;
    }
  }, []);

  useEffect(() => {
    void AudioManager.requestNotificationPermissions().catch(() => {});
    // The engine requests audio focus when playback starts. Whichever app plays
    // next revokes a launch-time request, and the engine never re-requests it.
    AudioManager.setSystemOptions({
      ios: { category: 'playback', mode: 'default' },
    });

    enablePlaybackControls();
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
        if (event.type === 'began') {
          wasPlayingBeforeInterruption.current = isPlayingRef.current;
          if (isPlayingRef.current) void togglePlaybackRef.current();
        } else if (event.type === 'ended' && event.shouldResume) {
          if (wasPlayingBeforeInterruption.current && !isPlayingRef.current) {
            void togglePlaybackRef.current();
          }
        }
      },
    );

    const play = PlaybackNotificationManager.addEventListener(
      'playbackNotificationPlay',
      () => {
        if (!isPlayingRef.current) void togglePlaybackRef.current();
      },
    );
    const pause = PlaybackNotificationManager.addEventListener(
      'playbackNotificationPause',
      () => {
        if (isPlayingRef.current) void togglePlaybackRef.current();
      },
    );
    const stop = PlaybackNotificationManager.addEventListener(
      'playbackNotificationStop',
      () => {
        if (isPlayingRef.current) void togglePlaybackRef.current();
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

  // Repaint the notification when the library metadata behind it changes.
  useEffect(() => {
    showCurrent();
  }, [songs, artistNameById, releaseById, removedNowPlaying, showCurrent]);

  // Skip, play and pause come from the engine store; position ticks are ignored
  // here because the interval above only refreshes elapsed time.
  useEffect(() => {
    let lastUri: string | null | undefined;
    let lastPlaying: boolean | undefined;
    let lastDuration: number | undefined;

    const refreshIfChanged = () => {
      const snapshot = audioEngine.getSnapshot();
      isPlayingRef.current = snapshot.isPlaying;
      if (
        snapshot.currentUri === lastUri &&
        snapshot.isPlaying === lastPlaying &&
        snapshot.duration === lastDuration
      ) {
        return;
      }
      lastUri = snapshot.currentUri;
      lastPlaying = snapshot.isPlaying;
      lastDuration = snapshot.duration;
      showCurrent();
    };

    const initial = audioEngine.getSnapshot();
    lastUri = initial.currentUri;
    lastPlaying = initial.isPlaying;
    lastDuration = initial.duration;
    isPlayingRef.current = initial.isPlaying;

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
