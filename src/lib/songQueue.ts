type QueueActions = {
  queueEnqueue: (uri: string, currentRoute?: string) => void;
  queuePlayNext: (uri: string, currentRoute?: string) => void;
};

/**
 * Inserts the songs into the playback queue in their listed order. `next`
 * inserts one slot after the current track, so a running queue needs the list
 * reversed; with no queue the first insert starts playback and the rest
 * append in order.
 */
export function queueSongs(
  songs: readonly { uri: string }[],
  position: 'next' | 'end',
  hasActiveQueue: boolean,
  actions: QueueActions,
  currentRoute: string,
): number {
  const ordered =
    position === 'next' && hasActiveQueue ? [...songs].reverse() : songs;
  for (const song of ordered) {
    if (position === 'next') {
      actions.queuePlayNext(song.uri, currentRoute);
    } else {
      actions.queueEnqueue(song.uri, currentRoute);
    }
  }
  return songs.length;
}

export function queuedSongsMessage(
  count: number,
  position: 'next' | 'end',
): string {
  const songs = count === 1 ? '1 song' : `${count} songs`;
  return position === 'next'
    ? `${songs} will play next`
    : `${songs} added to queue`;
}
