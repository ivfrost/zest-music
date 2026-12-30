import { audioEngine } from '@/audio/audioEngine';
import {
  completePlayLogEntry,
  createPlayLogEntry,
  finishPlayLogEntry,
  incrementCompletedPlay,
  incrementSkip,
  isPrivateStorageAvailable,
  recordPlayStart,
  updatePlayLogProgress,
} from '@/db/privateDb';
import useMusicLocations from '@/hooks/useMusicLocation';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import {
  type PlayOutcome,
  type PlaySessionState,
  accumulatePlayTime,
  createPlaySession,
  interruptionOutcome,
  naturalEndOutcome,
  userTrackChangeOutcome,
} from '@/lib/playSession';
import {
  noteSessionPlayCompleted,
  noteSessionPlayStarted,
  noteSessionSkip,
} from '@/lib/playStats';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  type ListeningEvent,
  setListeningEventHandler,
} from './listeningEvents';

const PROGRESS_PERSIST_INTERVAL_MS = 5000;

type ActiveSession = {
  logId: string;
  uri: string;
  identityKey: string;
  state: PlaySessionState;
  lastPersistedMs: number;
  completionRecorded: boolean;
};

/**
 * Turns playback events into listening history. Completion is half the track
 * or 4 minutes; skips only occur when the user moves to another track before
 * completion and 30 seconds. App kill, errors, interruptions, and pauses are
 * not skips.
 */
export function ListeningSync() {
  const { songs, artists, releases, artistNameById, releaseById } =
    useMusicLocations();
  const libraryRef = useRef({
    songs,
    artists,
    releases,
    artistNameById,
    releaseById,
  });
  libraryRef.current = {
    songs,
    artists,
    releases,
    artistNameById,
    releaseById,
  };
  const sessionRef = useRef<ActiveSession | null>(null);

  useEffect(() => {
    if (!isPrivateStorageAvailable()) return;

    const recordCompletion = (session: ActiveSession, now: number) => {
      if (session.completionRecorded || !session.state.completed) return;
      session.completionRecorded = true;
      const completedAt = session.state.completedAt ?? now;
      const listenedSeconds = session.state.listenedMs / 1000;
      completePlayLogEntry(session.logId, completedAt, listenedSeconds);
      incrementCompletedPlay(session.identityKey);
      noteSessionPlayCompleted(session.uri);
      getListenBrainz()?.onListenCompleted(session.logId);
    };

    const finalize = (event: ListeningEvent, now = Date.now()) => {
      const session = sessionRef.current;
      if (!session) return;
      sessionRef.current = null;

      let outcome: PlayOutcome;
      if (event === 'userTrackChange') {
        outcome = userTrackChangeOutcome(session.state);
      } else if (event === 'naturalEnd' || event === 'stop') {
        outcome = naturalEndOutcome(session.state);
      } else {
        outcome = interruptionOutcome(session.state);
      }

      if (session.state.completed) recordCompletion(session, now);
      const listenedSeconds = session.state.listenedMs / 1000;
      if (outcome === 'skipped') {
        incrementSkip(session.identityKey);
        noteSessionSkip(session.uri);
      }
      finishPlayLogEntry({
        id: session.logId,
        status: outcome,
        endedAt: now,
        listenedSeconds,
        completedAt: session.state.completedAt,
      });
    };

    setListeningEventHandler(event => {
      if (event === 'historyCleared') {
        sessionRef.current = null;
        return;
      }
      finalize(event);
    });

    const startSession = (uri: string) => {
      // A leftover session on same-track reload is interrupted, never a skip.
      finalize('error');

      const now = Date.now();
      const library = libraryRef.current;
      const song = library.songs.find(item => item.uri === uri) ?? null;
      const artistNames = song
        ? song.artistIds
            .map(artistId => library.artistNameById.get(artistId))
            .filter((name): name is string => Boolean(name))
        : [];
      const release = song
        ? (library.releaseById.get(song.releaseId) ?? null)
        : null;
      const artistMbids = song
        ? song.artistIds
            .map(
              artistId =>
                library.artists.find(artist => artist.id === artistId)
                  ?.musicBrainzId ?? null,
            )
            .filter((mbid): mbid is string => Boolean(mbid))
        : [];
      const identityKey = song?.identityKey || `uri:${uri}`;
      const durationSeconds = song?.duration ?? null;
      const logId = createPlayLogEntry(
        {
          id: randomUUID(),
          songId: song?.id ?? null,
          identityKey,
          title: song?.title ?? 'Unknown track',
          artistName: artistNames.length
            ? artistNames.join(', ')
            : 'Unknown Artist',
          releaseName: release?.title ?? null,
          recordingMbid: song?.musicBrainzRecordingId ?? null,
          releaseMbid: release?.musicBrainzId ?? null,
          artistMbidsJson: artistMbids.length
            ? JSON.stringify(artistMbids)
            : null,
          durationSeconds,
        },
        now,
      );
      recordPlayStart({
        identityKey,
        songId: song?.id ?? null,
        startedAt: now,
      });
      noteSessionPlayStarted(uri, now);

      sessionRef.current = {
        logId,
        uri,
        identityKey,
        state: createPlaySession(now, durationSeconds),
        lastPersistedMs: 0,
        completionRecorded: false,
      };
    };

    const unsubscribeTrack = audioEngine.onTrackPlayed(startSession);

    let lastSnapshot = audioEngine.getSnapshot();
    let lastTickAt = Date.now();
    const unsubscribeEngine = audioEngine.subscribe(() => {
      const snapshot = audioEngine.getSnapshot();
      const now = Date.now();
      const session = sessionRef.current;

      if (
        session &&
        lastSnapshot.currentUri === session.uri &&
        lastSnapshot.isPlaying
      ) {
        const delta = Math.max(0, now - lastTickAt);
        const updated = accumulatePlayTime(session.state, delta, now);
        session.state = updated.session;
        if (updated.completedNow) recordCompletion(session, now);
        if (
          session.state.listenedMs - session.lastPersistedMs >=
          PROGRESS_PERSIST_INTERVAL_MS
        ) {
          session.lastPersistedMs = session.state.listenedMs;
          updatePlayLogProgress(session.logId, session.state.listenedMs / 1000);
        }
      }

      lastSnapshot = snapshot;
      lastTickAt = now;
    });

    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state !== 'background' && state !== 'inactive') return;
      const session = sessionRef.current;
      if (!session) return;
      updatePlayLogProgress(session.logId, session.state.listenedMs / 1000);
    });

    return () => {
      setListeningEventHandler(null);
      unsubscribeTrack();
      unsubscribeEngine();
      appStateSubscription.remove();
    };
  }, []);

  return null;
}
