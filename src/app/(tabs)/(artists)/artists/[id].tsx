import { createQueueFromSongList } from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { PlayButton } from '@/components/PlayButton';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { ROW_SEPARATOR_INSET, Row } from '@/components/Row';
import { useRowSeparator } from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { useArtistImages } from '@/hooks/useArtistImages';
import { useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useCurrentSongUri } from '@/hooks/usePlaybackState';
import { usePreferences } from '@/hooks/usePreferences';
import { setAlbumFilter } from '@/lib/albumFilter';
import { ARTIST_HERO_SIZE } from '@/lib/artistImagePolicy';
import { artistImageUrl } from '@/lib/artistImages';
import { artistSongs as songsForArtist } from '@/lib/artistSongs';
import { nameCollator } from '@/lib/collator';
import { openExternalSearch } from '@/lib/externalSearch';
import { imageSource } from '@/lib/http';
import { creditLine, creditName } from '@/lib/imageCredit';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import {
  DENSE_ROW_HEIGHT,
  LIBRARY_LIST_PROPS,
  LIBRARY_SEPARATOR_HEIGHT,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { queueSongs, queuedSongsMessage } from '@/lib/songQueue';
import { spacing } from '@/theme';
import { Image } from 'expo-image';
import { openURL } from 'expo-linking';
import {
  Stack,
  router,
  useIsFocused,
  useLocalSearchParams,
  usePathname,
} from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

const ALBUM_ICON = {
  ios: 'square.stack',
  android: 'album',
  web: 'album',
} as const;

export default function ArtistDetailScreen() {
  const isFocused = useIsFocused();
  const currentUri = useCurrentSongUri(isFocused);
  const { id } = useLocalSearchParams<{ id: string }>();
  const currentRoute = usePathname();
  const { artists, songs, releaseById } = useMusicLocations();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const { preferences } = usePreferences();
  const { playTrack, queueEnqueue, queuePlayNext } = useAudioActions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const artist = artists.find(candidate => candidate.id === id);

  const artistList = useMemo(() => (artist ? [artist] : []), [artist]);
  const artistImages = useArtistImages(artistList, preferences.artistImages);
  const image = artist ? (artistImages.get(artist.id) ?? null) : null;
  const imageUri = image ? artistImageUrl(image, 'hero') : null;

  const albums = useMemo(() => {
    if (!artist) return [];

    const songCountByRelease = new Map<string, number>();
    for (const song of songs) {
      if (!artist.releaseIds.includes(song.releaseId)) continue;
      songCountByRelease.set(
        song.releaseId,
        (songCountByRelease.get(song.releaseId) ?? 0) + 1,
      );
    }

    return artist.releaseIds
      .flatMap(releaseId => {
        const release = releaseById.get(releaseId);
        if (!release) return [];
        return [
          {
            release,
            songCount: songCountByRelease.get(releaseId) ?? 0,
          },
        ];
      })
      .sort((a, b) => {
        const yearA = a.release.releaseYear;
        const yearB = b.release.releaseYear;
        if (yearA != null && yearB != null && yearA !== yearB) {
          return yearB - yearA;
        }
        if (yearA != null && yearB == null) return -1;
        if (yearA == null && yearB != null) return 1;
        return nameCollator.compare(a.release.title, b.release.title);
      });
  }, [artist, songs, releaseById]);

  const artistSongs = useMemo(
    () => (artist ? songsForArtist(songs, artist) : []),
    [artist, songs],
  );

  const hasSongs = artistSongs.length > 0;
  const countLabel = `${albums.length} ${
    albums.length === 1 ? 'album' : 'albums'
  } · ${artistSongs.length} ${artistSongs.length === 1 ? 'song' : 'songs'}`;
  const rowPitch = DENSE_ROW_HEIGHT + LIBRARY_SEPARATOR_HEIGHT;
  const renderSeparator = useRowSeparator(dividerColor, ROW_SEPARATOR_INSET);

  const openAlbum = (releaseId: string) => {
    setAlbumFilter(releaseId);
    router.navigate('/songs');
  };

  const artistMenuOptions = hasSongs
    ? [
        'Search on YouTube',
        'Play all next',
        'Add all to queue',
        'Add all to playlist',
      ]
    : ['Search on YouTube'];

  const queueAll = (position: 'next' | 'end') => {
    const count = queueSongs(
      artistSongs,
      position,
      Boolean(currentUri),
      { queueEnqueue, queuePlayNext },
      currentRoute,
    );
    if (count > 0) {
      setSnackbar({
        id: Date.now(),
        text: queuedSongsMessage(count, position),
      });
    }
  };

  const handleArtistAction = (index: number) => {
    switch (artistMenuOptions[index]) {
      case 'Search on YouTube':
        if (artist) void openExternalSearch(artist.name);
        break;
      case 'Play all next':
        queueAll('next');
        break;
      case 'Add all to queue':
        queueAll('end');
        break;
      case 'Add all to playlist':
        setPickerOpen(true);
        break;
    }
  };

  const playFirst = (shuffle: boolean) => {
    const firstSong = artistSongs[0];
    if (!firstSong) return;
    void playTrack(
      firstSong.uri,
      {
        currentRoute,
        label: artist ? `Artist: ${artist.name}` : 'Artist',
        queue: createQueueFromSongList(artistSongs, firstSong.uri),
      },
      shuffle ? { shuffle: true } : undefined,
    );
  };

  return (
    <View
      style={{ flex: 1, paddingBottom: MINI_PLAYER_CLEARANCE }}
      className="bg-background"
    >
      <Stack.Screen
        options={{
          title: '',
          headerRight: artist
            ? () => (
                <IconButton
                  icon={{
                    ios: 'ellipsis',
                    android: 'more_vert',
                    web: 'more_vert',
                  }}
                  accessibilityLabel="Artist actions"
                  tintColor={colors.onBackground}
                  onPress={() => setMenuOpen(true)}
                />
              )
            : undefined,
        }}
      />
      <View className="mx-4 mt-4 flex-1 overflow-hidden rounded-md3-xl bg-surface-container-low">
        <FlatList
          className="flex-1"
          {...LIBRARY_LIST_PROPS}
          getItemLayout={fixedItemLayout(rowPitch)}
          data={albums}
          keyExtractor={album => album.release.id}
          ItemSeparatorComponent={renderSeparator}
          contentContainerStyle={{ paddingBottom: spacing.sm }}
          ListHeaderComponent={
            <View
              style={{
                alignItems: 'center',
                paddingHorizontal: 20,
                paddingTop: 24,
                paddingBottom: 16,
              }}
            >
              <View
                style={{
                  width: ARTIST_HERO_SIZE,
                  height: ARTIST_HERO_SIZE,
                  borderRadius: 20,
                  overflow: 'hidden',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.surfaceContainerHigh,
                }}
              >
                {imageUri ? (
                  <Image
                    accessible={false}
                    source={imageSource(imageUri)}
                    style={{ width: '100%', height: '100%' }}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <SymbolView
                    name={{
                      ios: 'person.fill',
                      android: 'person',
                      web: 'person',
                    }}
                    size={64}
                    tintColor={colors.onSurfaceVariant}
                  />
                )}
              </View>
              {/* 4dp under the picture and 8dp above the name, kept when there is
                  no credit. The 48dp touch area reaches up over the picture. */}
              <View style={{ height: 48, marginTop: -spacing.xl }}>
                {image ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={creditLine(image.credit)}
                    accessibilityHint="Opens the picture on Wikimedia Commons"
                    onPress={() => void openURL(image.credit.page)}
                    className="h-full flex-row items-start active:opacity-70"
                    style={{ paddingTop: spacing.xxl }}
                  >
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.2}
                      className="shrink text-body-small text-on-surface-variant"
                    >
                      {creditName(image.credit)}
                    </Text>
                    {image.credit.license ? (
                      <Text
                        maxFontSizeMultiplier={1.2}
                        className="text-body-small text-on-surface-variant"
                      >
                        {` · ${image.credit.license}`}
                      </Text>
                    ) : null}
                  </Pressable>
                ) : null}
              </View>
              <Text
                numberOfLines={2}
                className="text-center text-headline-small font-semibold text-on-surface"
              >
                {artist?.name ?? 'Unknown artist'}
              </Text>
              <Text
                className="text-body-medium text-on-surface-variant"
                style={{ marginTop: 4 }}
              >
                {countLabel}
              </Text>
              <View
                className="flex-row items-center"
                style={{ marginTop: 20, columnGap: 12 }}
              >
                <PlayButton
                  variant="pill"
                  tone="filled"
                  label="Play"
                  iconSize={22}
                  accessibilityLabel={`Play artist, ${artistSongs.length} songs`}
                  disabled={!hasSongs}
                  onPress={() => playFirst(false)}
                />
                <IconButton
                  variant="tonal"
                  icon={{ ios: 'shuffle', android: 'shuffle', web: 'shuffle' }}
                  accessibilityLabel={`Shuffle artist, ${artistSongs.length} songs`}
                  disabled={!hasSongs}
                  onPress={() => playFirst(true)}
                  size={48}
                  iconSize={24}
                />
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState title="No albums" icon={ALBUM_ICON} />
          }
          renderItem={({ item: album }) => (
            <Row
              dense
              title={album.release.title}
              subtitle={`${
                album.release.releaseYear
                  ? `${album.release.releaseYear} · `
                  : ''
              }${album.songCount} ${album.songCount === 1 ? 'song' : 'songs'}`}
              artworkUri={album.release.artworkUri}
              icon={ALBUM_ICON}
              iconColor={colors.onSurfaceVariant}
              rippleColor={rippleColor}
              onPress={() => openAlbum(album.release.id)}
              showChevron
            />
          )}
        />
        <View
          pointerEvents="none"
          className="absolute inset-x-0 bg-surface-container-low"
          style={{ bottom: -1, height: LIBRARY_SEPARATOR_HEIGHT + 2 }}
        />
      </View>
      <ActionSheet
        visible={menuOpen && artist !== undefined}
        title={artist?.name}
        message={countLabel}
        options={artistMenuOptions}
        onSelect={index => {
          setMenuOpen(false);
          handleArtistAction(index);
        }}
        onCancel={() => setMenuOpen(false)}
      />
      <PlaylistPicker
        visible={pickerOpen}
        songIds={pickerOpen ? artistSongs.map(song => song.id) : null}
        onClose={() => setPickerOpen(false)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </View>
  );
}
