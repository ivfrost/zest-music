import { FeatureHint } from '@/components/FeatureHint';
import { GotItCard } from '@/components/GotItCard';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { SearchOverlay } from '@/components/SearchOverlay';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { UntaggedCard } from '@/components/UntaggedCard';
import {
  MiniPlayerAccessory,
  PlayerLayer,
} from '@/components/player/PlayerLayer';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { setConnectOfferListener } from '@/lib/listenbrainz/offer';
import { closeSearch, useIsSearchOpen } from '@/lib/searchOverlay';
import { type TabName, reselectTab } from '@/lib/tabReselect';
import { router, usePathname, useSegments } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

export default function TabsLayout() {
  const isSearchOpen = useIsSearchOpen();
  const [playlistSongId, setPlaylistSongId] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [layoutHeight, setLayoutHeight] = useState(0);
  const pathname = usePathname();
  // The press fires before the tab changes, so this is the tab being left.
  const focusedTab = useRef<string | undefined>(undefined);
  focusedTab.current = (useSegments() as string[])[1];
  const { vars: themeVars } = useMaterialTheme();
  const path = pathname.replace(/\/$/, '') || '/';
  const showSnackbar = useCallback(
    (text: string) => setSnackbar({ id: Date.now(), text }),
    [],
  );

  useEffect(() => {
    setConnectOfferListener(() =>
      setSnackbar({
        id: Date.now(),
        text: 'Connect ListenBrainz? Listens and favorites are public.',
        action: {
          label: 'Connect',
          onPress: () => router.push('/(settings)/listenbrainz'),
        },
      }),
    );
    return () => setConnectOfferListener(null);
  }, []);

  return (
    <View
      onLayout={event => setLayoutHeight(event.nativeEvent.layout.height)}
      style={[themeVars, { flex: 1 }]}
    >
      <View className="flex-1">
        <NativeTabs
          screenListeners={({ route }) => ({
            tabPress: () => {
              // A tab without its own layout is named like `songs/index`.
              const tab = route.name.split('/')[0];
              if (tab === focusedTab.current) reselectTab(tab as TabName);
            },
          })}
        >
          {Platform.OS === 'ios' ? (
            <NativeTabs.BottomAccessory>
              <MiniPlayerAccessory />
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

      <PlayerLayer
        layoutHeight={layoutHeight}
        onAddToPlaylist={setPlaylistSongId}
        onSnackbar={showSnackbar}
      />

      {/* First, so the other cards draw over it. */}
      <FeatureHint />
      <UntaggedCard />
      <GotItCard />

      {playlistSongId ? (
        <PlaylistPicker
          visible
          songIds={[playlistSongId]}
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
                : path.startsWith('/playlists')
                  ? 'playlists'
                  : 'songs'
          }
          onClose={closeSearch}
          onAddToPlaylist={songId => setPlaylistSongId(songId)}
        />
      ) : null}
    </View>
  );
}
