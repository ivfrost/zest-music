/** A previous press this far into a track restarts it. */
export const RESTART_AFTER_SECONDS = 3;

type Repeat = 'off' | 'one' | 'all';

/** Queue position that next moves to, or null when nothing follows. */
export function nextTarget(
  index: number,
  length: number,
  repeat: Repeat,
): number | null {
  if (index < 0 || length === 0) return null;
  if (index + 1 < length) return index + 1;
  return repeat === 'all' ? 0 : null;
}

/** Queue position that previous moves to, or null to restart the track. */
export function previousTarget(
  index: number,
  heardSeconds: number,
): number | null {
  if (heardSeconds >= RESTART_AFTER_SECONDS || index <= 0) return null;
  return index - 1;
}

/** Which skip buttons work. Loading is deliberately not part of it. */
export function skipControls(index: number, length: number, repeat: Repeat) {
  return {
    canSkipPrevious: index >= 0,
    canSkipNext: nextTarget(index, length, repeat) !== null,
  };
}
