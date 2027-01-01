import AsyncStorage from '@react-native-async-storage/async-storage';

export const STORAGE_KEYS = {
  musicLocations: '@zestmusic/musicLocations',
  musicScanTimes: '@zestmusic/musicScanTimes',
  releaseYearBackfill: '@zestmusic/releaseYearBackfill',
  librarySnapshot: '@zestmusic/librarySnapshot',
  audioCacheIndex: '@zestmusic/audioCacheIndex',
  playbackSession: '@zestmusic/playbackSession',
  playbackPosition: '@zestmusic/playbackPosition',
  preferences: '@zestmusic/preferences',
  artistImages: '@zestmusic/artistImages',
  untaggedSeen: '@zestmusic/untaggedSeen',
  untaggedRemindedAt: '@zestmusic/untaggedRemindedAt',
  untaggedUnticked: '@zestmusic/untaggedUnticked',
} as const;

export { AsyncStorage as storage };
