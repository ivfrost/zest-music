/**
 * Pure listening-session rules. Completion is half the track or 4 minutes,
 * whichever is lower. A skip only happens when the user moves to another
 * track before completion and before 30 seconds of actual playing. Short tracks
 * whose completion threshold is under 30 seconds complete before they can skip.
 */
export const COMPLETION_MAX_SECONDS = 240;
export const SKIP_THRESHOLD_SECONDS = 30;

export type PlayOutcome =
  | 'completed'
  | 'skipped'
  | 'ended_early'
  | 'interrupted';

export type PlaySessionState = {
  startedAt: number;
  listenedMs: number;
  durationSeconds: number | null;
  completed: boolean;
  completedAt: number | null;
};

export function completionThresholdSeconds(
  durationSeconds: number | null | undefined,
): number {
  if (
    durationSeconds == null ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    return COMPLETION_MAX_SECONDS;
  }
  return Math.min(durationSeconds / 2, COMPLETION_MAX_SECONDS);
}

export function createPlaySession(
  startedAt: number,
  durationSeconds: number | null,
): PlaySessionState {
  return {
    startedAt,
    listenedMs: 0,
    durationSeconds,
    completed: false,
    completedAt: null,
  };
}

export function accumulatePlayTime(
  session: PlaySessionState,
  deltaMs: number,
  now: number,
): { session: PlaySessionState; completedNow: boolean } {
  const listenedMs = session.listenedMs + Math.max(0, deltaMs);
  const completedNow =
    !session.completed &&
    listenedMs >= completionThresholdSeconds(session.durationSeconds) * 1000;
  if (listenedMs === session.listenedMs && !completedNow) {
    return { session, completedNow: false };
  }
  return {
    session: {
      ...session,
      listenedMs,
      completed: session.completed || completedNow,
      completedAt: completedNow ? now : session.completedAt,
    },
    completedNow,
  };
}

/** User explicitly moved to another track (next, previous, or picked a song). */
export function userTrackChangeOutcome(session: PlaySessionState): PlayOutcome {
  if (session.completed) return 'completed';
  if (session.listenedMs / 1000 < SKIP_THRESHOLD_SECONDS) return 'skipped';
  return 'ended_early';
}

/** Natural end, repeat wrap, or stop control: never counts as a skip. */
export function naturalEndOutcome(session: PlaySessionState): PlayOutcome {
  return session.completed ? 'completed' : 'ended_early';
}

/** App kill, playback error, or interruption: never counts as a skip. */
export function interruptionOutcome(session: PlaySessionState): PlayOutcome {
  return session.completed ? 'completed' : 'interrupted';
}
