import { describe, expect, it } from 'vitest';
import {
  type SwipeCells,
  claimLoadRequest,
  clampSlot,
  followPlayer,
  queueIndexForSlot,
  swipeStep,
  takeLoadSlot,
} from './coverStrip';

function cell<T>(initial: T) {
  let value = initial;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
  };
}

/** Drives the cells in the order the gesture and the slide animation do. */
function strip(start = 3) {
  const cells: SwipeCells = {
    touching: cell(false),
    sliding: cell(false),
    target: cell(start),
    settled: cell(start),
    requested: cell(false),
  };
  let requests = 0;
  const send = () => {
    if (claimLoadRequest(cells)) requests += 1;
  };
  return {
    cells,
    requests: () => requests,
    touch: () => cells.touching.set(true),
    release(step: number) {
      cells.target.set(cells.target.get() + step);
      cells.sliding.set(true);
    },
    lift() {
      cells.touching.set(false);
      send();
    },
    land() {
      cells.sliding.set(false);
      send();
    },
    handle: () => takeLoadSlot(cells),
  };
}

describe('cover strip', () => {
  it('stops at the restart slot and at the end of the queue', () => {
    expect(clampSlot(-2, 5, false)).toBe(-1);
    expect(clampSlot(5, 5, false)).toBe(4);
    expect(clampSlot(12, 5, true)).toBe(12);
  });

  it('maps slots to queue positions', () => {
    expect(queueIndexForSlot(-1, 5, false)).toBe(0);
    expect(queueIndexForSlot(3, 5, false)).toBe(3);
    expect(queueIndexForSlot(5, 5, false)).toBeNull();
    expect(queueIndexForSlot(7, 5, true)).toBe(2);
    expect(queueIndexForSlot(0, 0, true)).toBeNull();
  });

  it('accepts a swipe by distance or by a flick', () => {
    expect(swipeStep(-100, 0, 300)).toBe(1);
    expect(swipeStep(100, 0, 300)).toBe(-1);
    expect(swipeStep(-20, -900, 300)).toBe(1);
    expect(swipeStep(-20, -100, 300)).toBe(0);
    expect(swipeStep(0, -900, 300)).toBe(0);
  });
});

describe('when a swipe loads', () => {
  it('waits for the cover to land after the finger lifts', () => {
    const s = strip();
    s.touch();
    s.release(1);
    s.lift();
    expect(s.requests()).toBe(0);
    s.land();
    expect(s.requests()).toBe(1);
    expect(s.handle()).toBe(4);
  });

  it('waits for the finger when the cover lands first', () => {
    const s = strip();
    s.touch();
    s.release(1);
    s.land();
    expect(s.requests()).toBe(0);
    s.lift();
    expect(s.handle()).toBe(4);
  });

  it('cancels the pending load on a new touch', () => {
    const s = strip();
    s.touch();
    s.release(1);
    s.lift();
    s.land();
    s.touch(); // before JavaScript got to the request
    expect(s.handle()).toBeNull();
    s.release(1);
    s.lift();
    s.land();
    expect(s.handle()).toBe(5);
  });

  it('loads nothing for a cancelled swipe', () => {
    const s = strip();
    s.touch();
    s.release(0);
    s.lift();
    s.land();
    expect(s.requests()).toBe(0);
    expect(s.handle()).toBeNull();
  });

  it('loads nothing for a swipe undone before it loaded', () => {
    const s = strip();
    for (const step of [1, -1]) {
      s.touch();
      s.release(step);
      s.lift();
    }
    s.land();
    expect(s.requests()).toBe(0);
  });

  it('keeps one request and only the latest target', () => {
    const s = strip();
    for (let i = 0; i < 6; i += 1) {
      s.touch();
      s.release(1);
      s.lift();
      s.land(); // JavaScript stays busy the whole time
    }
    expect(s.requests()).toBe(1);
    expect(s.handle()).toBe(9);
    expect(s.handle()).toBeNull();
  });

  it('drops a pending swipe when a button or a track end moves the queue', () => {
    const s = strip();
    s.touch();
    s.release(1);
    followPlayer(s.cells, 7);
    s.lift();
    expect(s.requests()).toBe(0);
    expect(s.handle()).toBeNull();
  });
});
