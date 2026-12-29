import { createQueueFromSongList } from '@/audio/trackHelpers';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { PlayButton } from '@/components/PlayButton';
import { ROW_SEPARATOR_INSET, Row } from '@/components/Row';
import { useRowSeparator } from '@/components/RowSeparator';
import { useArtistImages } from '@/hooks/useArtistImages';
import { useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { usePreferences } from '@/hooks/usePreferences';
import { setAlbumFilter } from '@/lib/albumFilter';
import { artistImageUrl } from '@/lib/artistImages';
import { nameCollator } from '@/lib/collator';
import { imageSource } from '@/lib/http';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import {
  DENSE_ROW_HEIGHT,
  LIBRARY_LIST_PROPS,
  LIBRARY_SEPARATOR_HEIGHT,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { artistImageSource } from '@/lib/preferences';
import { spacing } from '@/theme';
import { Image } from 'expo-image';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { FlatList, Text, View } from 'react-native';

const ARTIST_HERO_SIZE = 160;
const ALBUM_ICON = {
  ios: 'square.stack',
  android: 'album',
  web: 'album',
} as const;

export default function ArtistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const currentRoute = usePathname();
  const { artists, songs, releaseById } = useMusicLocations();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const { preferences } = usePreferences();
  const { playTrack } = useAudioActions();
  const artist = artists.find(candidate => candidate.id === id);

  const artistList = useMemo(() => (artist ? [artist] : []), [artist]);
  const artistImages = useArtistImages(
    artistList,
    artistImageSource(preferences),
  );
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

  const artistSongs = useMemo(() => {
    if (!artist) return [];
    const releaseIds = new Set(artist.releaseIds);
    return songs.filter(song => releaseIds.has(song.releaseId));
  }, [artist, songs]);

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
              <Text
                numberOfLines={2}
                className="text-center text-headline-small font-semibold text-on-surface"
                style={{ marginTop: 20 }}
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
          className="absolute inset-x-0 bottom-0 bg-surface-container-low"
          style={{ height: LIBRARY_SEPARATOR_HEIGHT + 1 }}
        />
      </View>
    </View>
  );
}
