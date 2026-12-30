/**
 * Rules of the swipeable cover strip. A slot is a queue position: `-1` restarts
 * the first track, and a repeating queue continues past its end.
 */

export function clampSlot(slot: number, count: number, wraps: boolean): number {
  'worklet';
  const last = wraps ? Number.POSITIVE_INFINITY : count - 1;
  return Math.max(-1, Math.min(last, slot));
}

/** Queue index whose cover a slot shows, or null past the end. */
export function queueIndexForSlot(
  slot: number,
  count: number,
  wraps: boolean,
): number | null {
  'worklet';
  if (count <= 0) return null;
  if (slot < 0) return 0;
  if (slot < count) return slot;
  return wraps ? slot % count : null;
}

/** 1 skips forward, -1 goes back, 0 stays. `travel` is measured from touch-down. */
export function swipeStep(
  travel: number,
  velocity: number,
  width: number,
): -1 | 0 | 1 {
  'worklet';
  const threshold = Math.max(36, width * 0.14);
  if (travel < -threshold || (velocity < -400 && travel < -8)) return 1;
  if (travel > threshold || (velocity > 400 && travel > 8)) return -1;
  return 0;
}

type Cell<T> = { get: () => T; set: (value: T) => void };

/**
 * State shared by the gesture (UI thread) and the load request (JS thread).
 * A load needs both a lifted finger and a cover at rest.
 */
export type SwipeCells = {
  touching: Cell<boolean>;
  sliding: Cell<boolean>;
  /** Slot the latest swipe is heading to. Only this one is ever loaded. */
  target: Cell<number>;
  /** Slot last loaded, or that the player moved to by itself. */
  settled: Cell<number>;
  /** A load request is already on its way to JavaScript. */
  requested: Cell<boolean>;
};

/** True when the caller should send the one load request to JavaScript. */
export function claimLoadRequest(cells: SwipeCells): boolean {
  'worklet';
  if (cells.requested.get()) return false;
  if (cells.touching.get() || cells.sliding.get()) return false;
  if (cells.target.get() === cells.settled.get()) return false;
  cells.requested.set(true);
  return true;
}

/**
 * The slot to load when the request is handled, or null. A finger that came
 * down meanwhile cancels it, and a swipe undone before then loads nothing.
 */
export function takeLoadSlot(cells: SwipeCells): number | null {
  cells.requested.set(false);
  if (cells.touching.get() || cells.sliding.get()) return null;
  const slot = cells.target.get();
  if (slot === cells.settled.get()) return null;
  cells.settled.set(slot);
  return slot;
}

/** The player moved without a swipe. Drops any swipe still pending. */
export function followPlayer(cells: SwipeCells, slot: number): void {
  cells.sliding.set(false);
  cells.target.set(slot);
  cells.settled.set(slot);
}
