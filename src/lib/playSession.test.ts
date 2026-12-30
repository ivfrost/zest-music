import {
  accumulatePlayTime,
  completionThresholdSeconds,
  createPlaySession,
  interruptionOutcome,
  naturalEndOutcome,
  userTrackChangeOutcome,
} from '@/lib/playSession';
import { describe, expect, it } from 'vitest';

describe('play session rules', () => {
  it('completes at half the track or 4 minutes, whichever is lower', () => {
    expect(completionThresholdSeconds(120)).toBe(60);
    expect(completionThresholdSeconds(600)).toBe(240);
    expect(completionThresholdSeconds(400)).toBe(200);
  });

  it('marks completion at the threshold and only once', () => {
    let session = createPlaySession(1_000, 200); // threshold 100s
    let result = accumulatePlayTime(session, 99_000, 100_000);
    expect(result.completedNow).toBe(false);
    session = result.session;

    result = accumulatePlayTime(session, 1_000, 101_000);
    expect(result.completedNow).toBe(true);
    expect(result.session.completedAt).toBe(101_000);
    session = result.session;

    result = accumulatePlayTime(session, 60_000, 161_000);
    expect(result.completedNow).toBe(false);
    expect(result.session.listenedMs).toBe(160_000);
  });

  it('does not count paused time: only the supplied playing delta accumulates', () => {
    let session = createPlaySession(0, 200);
    session = accumulatePlayTime(session, 10_000, 10_000).session;
    // 5 minutes paused: no accumulate call is made while paused.
    const result = accumulatePlayTime(session, 0, 310_000);
    expect(result.session.listenedMs).toBe(10_000);
  });

  it('counts a skip only when the user moves to another track before completion and 30 s', () => {
    const early = accumulatePlayTime(
      createPlaySession(0, 200),
      20_000,
      20_000,
    ).session;
    expect(userTrackChangeOutcome(early)).toBe('skipped');

    const after30 = accumulatePlayTime(
      createPlaySession(0, 200),
      30_000,
      30_000,
    ).session;
    expect(userTrackChangeOutcome(after30)).toBe('ended_early');

    const completed = accumulatePlayTime(
      createPlaySession(0, 40),
      20_000,
      20_000,
    ).session;
    expect(userTrackChangeOutcome(completed)).toBe('completed');
  });

  it('gives completion priority over skip for tracks whose threshold is under 30 s', () => {
    // 40 s track: threshold is 20 s.
    const result = accumulatePlayTime(createPlaySession(0, 40), 20_000, 20_000);
    expect(result.completedNow).toBe(true);
    expect(userTrackChangeOutcome(result.session)).toBe('completed');
  });

  it('never reports a skip for natural end, stop, error or interruption', () => {
    const early = accumulatePlayTime(
      createPlaySession(0, 200),
      10_000,
      10_000,
    ).session;
    expect(naturalEndOutcome(early)).toBe('ended_early');
    expect(interruptionOutcome(early)).toBe('interrupted');
  });
});
