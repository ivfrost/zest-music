import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import {
  MiniPlayerAccessory,
  PlayerLayer,
} from '@/components/player/PlayerLayer';
import { SearchOverlay } from '@/components/SearchOverlay';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { TabBarContext } from '@/context/TabBarContext';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';

export default function TabsLayout() {
  const [isTabBarHidden, setIsTabBarHidden] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [playlistSongId, setPlaylistSongId] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [layoutHeight, setLayoutHeight] = useState(0);
  const pathname = usePathname();
  const { vars: themeVars } = useMaterialTheme();
  const path = pathname.replace(/\/$/, '') || '/';
  const tabBarContext = useMemo(() => ({ setIsTabBarHidden }), []);
  const showSnackbar = useCallback(
    (text: string) => setSnackbar({ id: Date.now(), text }),
    [],
  );
  const openSearch = useCallback(() => setIsSearchOpen(true), []);
  const closeSearch = useCallback(() => setIsSearchOpen(false), []);

  return (
    <View
      onLayout={event => setLayoutHeight(event.nativeEvent.layout.height)}
      style={[themeVars, { flex: 1 }]}
    >
      <TabBarContext value={tabBarContext}>
        <View className="flex-1">
          <NativeTabs hidden={isTabBarHidden}>
            {Platform.OS === 'ios' ? (
              <NativeTabs.BottomAccessory>
                <MiniPlayerAccessory onOpenSearch={openSearch} />
              </NativeTabs.BottomAccessory>
            ) : null}
            <NativeTabs.Trigger name="(artists)" accessibilityLabel="Artists">
              <NativeTabs.Trigger.Label>Artists</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon
                md={{ default: 'person', selected: 'person' }}
              />
            </NativeTabs.Trigger>

            <NativeTabs.Trigger name="songs" accessibilityLabel="Songs">
              <NativeTabs.Trigger.Label>Songs</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon
                md={{ default: 'music_note', selected: 'music_note' }}
              />
            </NativeTabs.Trigger>

            <NativeTabs.Trigger name="albums" accessibilityLabel="Albums">
              <NativeTabs.Trigger.Label>Albums</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon
                md={{ default: 'album', selected: 'album' }}
              />
            </NativeTabs.Trigger>

            <NativeTabs.Trigger name="playlists" accessibilityLabel="Playlists">
              <NativeTabs.Trigger.Label>Playlists</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon
                md={{ default: 'queue_music', selected: 'queue_music' }}
              />
            </NativeTabs.Trigger>
          </NativeTabs>
        </View>
      </TabBarContext>

      <PlayerLayer
        layoutHeight={layoutHeight}
        isTabBarHidden={isTabBarHidden}
        onOpenSearch={openSearch}
        onAddToPlaylist={setPlaylistSongId}
        onSnackbar={showSnackbar}
      />

      {playlistSongId ? (
        <PlaylistPicker
          visible
          songId={playlistSongId}
          onClose={() => setPlaylistSongId(null)}
          onResult={showSnackbar}
        />
      ) : null}
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />

      {isSearchOpen ? (
        <SearchOverlay
          initialScope={
            path === '/' || path.startsWith('/artists')
              ? 'artists'
              : path.startsWith('/albums')
                ? 'albums'
                : 'songs'
          }
          onClose={closeSearch}
          onAddToPlaylist={songId => setPlaylistSongId(songId)}
        />
      ) : null}
    </View>
  );
}
