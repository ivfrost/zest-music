export type HintId = 'similar-songs' | 'locate-song';

export const HINTS: readonly { id: HintId; title: string; text: string }[] = [
  {
    id: 'similar-songs',
    title: 'More like this',
    text: 'Hold any song and choose Play similar songs.',
  },
  {
    id: 'locate-song',
    title: 'Find the playing song',
    text: 'Hold the player bar at the bottom to jump to it.',
  },
];

export function nextHint(seen: readonly string[]) {
  return HINTS.find(hint => !seen.includes(hint.id)) ?? null;
}
