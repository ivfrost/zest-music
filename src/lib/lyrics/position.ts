import type { LyricLine } from './parse';

/** Index of the last timed line that has started, or -1. */
export function currentLineIndex(
  lines: readonly LyricLine[],
  positionSeconds: number,
): number {
  let found = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const time = lines[index].timeSeconds;
    if (time === null || time > positionSeconds) break;
    found = index;
  }
  return found;
}
