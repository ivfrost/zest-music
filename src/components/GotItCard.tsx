import { createQueueFromSongList } from '@/audio/trackHelpers';
import { IconButton } from '@/components/IconButton';
import { PressableScale } from '@/components/PressableScale';
import { addSongToPlaylist } from '@/db/library';
import { useAudioActions } from '@/hooks/useAudio';
import { useDiscoverVersion, useLibraryMatcher } from '@/hooks/useDiscover';
import { useFavorites } from '@/hooks/useFavorites';
import { useFavoriteSync } from '@/hooks/useListenBrainz';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { getDiscoverStore, notifyDiscover } from '@/lib/discover/service';
import { MINI_PLAYER_CLEARANCE, TAB_BAR_HEIGHT } from '@/lib/layout';
import { usePathname } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Tells the user when a wishlist song turns up in the library. Local only. */
export function GotItCard() {
  const version = useDiscoverVersion();
  const find = useLibraryMatcher();
  const { songs } = useMusicLocations();
  const db = useLibraryDatabase();
  const { playlistId: favoritesId } = useFavorites();
  const { noteFavoriteChange } = useFavoriteSync();
  const { playTrack } = useAudioActions();
  const currentRoute = usePathname();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (songs.length === 0) return;
    if (getDiscoverStore()?.matchWishlist(find)) notifyDiscover();
  }, [find, songs, version]);

  // version invalidates the read.
  const match = useMemo(() => {
    void version;
    for (const item of getDiscoverStore()?.list('matched') ?? []) {
      const song = songs.find(candidate => candidate.id === item.songId);
      if (song) return { item, song };
    }
    return null;
  }, [songs, version]);

  if (!match) return null;
  const { item, song } = match;
  const dismiss = () => {
    getDiscoverStore()?.remove(item.recordingMbid);
    notifyDiscover();
  };

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0 px-3"
      // The tab layout reaches the screen edge: clear the bar and the player.
      style={{
        paddingBottom: insets.bottom + TAB_BAR_HEIGHT + MINI_PLAYER_CLEARANCE,
      }}
    >
      <View className="rounded-md3-xl bg-surface-container-highest p-4">
        <View className="flex-row items-start gap-2">
          <View className="flex-1">
            <Text className="text-title-medium font-semibold text-on-surface">
              You got it
            </Text>
            <Text
              numberOfLines={2}
              className="text-body-medium text-on-surface-variant"
            >
              {item.title} by {item.artist}
            </Text>
          </View>
          <IconButton
            icon={{ ios: 'xmark', android: 'close', web: 'close' }}
            accessibilityLabel="Dismiss"
            onPress={dismiss}
            size={40}
          />
        </View>
        <View className="mt-2 flex-row justify-end gap-2">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Favorite"
            onPress={() => {
              if (!favoritesId) return;
              void addSongToPlaylist(db, song.id, favoritesId)
                .then(added => {
                  if (added) noteFavoriteChange([song.id], true);
                  dismiss();
                })
                .catch(() => console.warn('[Discover] Could not favorite'));
            }}
            className="min-h-12 justify-center rounded-md3-full px-5"
          >
            <Text className="text-label-large font-semibold text-primary">
              Favorite
            </Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Play"
            onPress={() => {
              void playTrack(song.uri, {
                currentRoute,
                label: 'Wishlist',
                queue: createQueueFromSongList([song], song.uri),
              });
              dismiss();
            }}
            className="min-h-12 justify-center rounded-md3-full bg-primary px-6"
          >
            <Text className="text-label-large font-semibold text-on-primary">
              Play
            </Text>
          </PressableScale>
        </View>
      </View>
    </View>
  );
}
