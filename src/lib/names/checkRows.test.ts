import { describe, expect, it } from 'vitest';
import { checkRows } from './checkRows';

const run = async (outcomes: boolean[]) => {
  const asked: number[] = [];
  const waits: number[] = [];
  let open = 0;
  let overlapped = false;
  const failed = await checkRows(
    outcomes.map((_, index) => index),
    async row => {
      overlapped ||= open > 0;
      open += 1;
      await Promise.resolve();
      open -= 1;
      asked.push(row);
      if (!outcomes[row]) throw new Error('MusicBrainz 503');
    },
    () => false,
    async ms => {
      waits.push(ms);
    },
  );
  return { asked: asked.length, failed, waits, overlapped };
};

describe('checkRows', () => {
  it('asks one at a time and goes on past a failure', async () => {
    expect(await run([false, true, true])).toEqual({
      asked: 3,
      failed: 1,
      waits: [5000],
      overlapped: false,
    });
  });

  it('waits longer after each failure, then gives up', async () => {
    expect(await run([false, false, false, true])).toMatchObject({
      asked: 3,
      failed: 3,
      waits: [5000, 10000],
    });
  });

  it('starts the waits over after a success', async () => {
    const outcomes = [false, false, true, false, false, true];
    expect(await run(outcomes)).toMatchObject({
      asked: 6,
      failed: 4,
      waits: [5000, 10000, 5000, 10000],
    });
  });
});
