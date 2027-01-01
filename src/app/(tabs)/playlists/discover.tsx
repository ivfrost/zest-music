import { createQueueFromSongList } from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Row } from '@/components/Row';
import { Segment } from '@/components/SegmentedList';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { useAudioActions } from '@/hooks/useAudio';
import { useDiscoverVersion, useLibraryMatcher } from '@/hooks/useDiscover';
import { useListenBrainzStatus } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import type { StoreLink } from '@/lib/discover/links';
import {
  findStoreLinks,
  getCachedRecommendations,
  getDiscoverStore,
  notifyDiscover,
} from '@/lib/discover/service';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import type { Recommendation } from '@/lib/listenbrainz/store';
import type { Song } from '@/types/songs';
import * as Linking from 'expo-linking';
import { router, usePathname } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { SectionList, Text, View } from 'react-native';

type Entry =
  | { type: 'owned'; item: Recommendation; song: Song }
  | { type: 'new' | 'wish'; item: Recommendation };

const BUTTON_STYLES = {
  filled: ['bg-primary', 'text-on-primary'],
  tonal: ['bg-primary-container', 'text-on-primary-container'],
  text: ['', 'text-primary'],
} as const;

function Button({
  label,
  onPress,
  variant = 'text',
}: {
  label: string;
  onPress: () => void;
  variant?: keyof typeof BUTTON_STYLES;
}) {
  const { rippleColor } = useMaterialTheme();
  const [container, content] = BUTTON_STYLES[variant];
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: rippleColor }}
      className={`min-h-12 items-center justify-center rounded-md3-full px-5 ${container}`}
    >
      <Text className={`text-label-large font-semibold ${content}`}>
        {label}
      </Text>
    </PressableScale>
  );
}

export default function DiscoverScreen() {
  const { vars: themeVars, colors, rippleColor } = useMaterialTheme();
  const status = useListenBrainzStatus();
  const version = useDiscoverVersion();
  const find = useLibraryMatcher();
  const { songs, releaseById } = useMusicLocations();
  const { playTrack } = useAudioActions();
  const currentRoute = usePathname();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [links, setLinks] = useState<{
    title: string;
    links: StoreLink[];
    failed: boolean;
  } | null>(null);
  const connected = Boolean(status?.connected) && !status?.authError;
  const paused = Boolean(status?.paused);

  const refresh = async (force: boolean) => {
    setLoading(true);
    const result = await getListenBrainz()?.refreshRecommendations(force);
    setLoading(false);
    setFailed(result === 'failed');
    if (result === 'updated') notifyDiscover();
  };

  // Opening the screen updates a stale list. Nothing is sent when off.
  useEffect(() => {
    if (!connected || paused) return;
    void getListenBrainz()
      ?.refreshRecommendations(false)
      .then(result => {
        setFailed(result === 'failed');
        if (result === 'updated') notifyDiscover();
      });
  }, [connected, paused]);

  const sections = useMemo(() => {
    void version;
    const store = getDiscoverStore();
    const wishlist = store?.list('wishlist') ?? [];
    const taken = new Set(
      [...wishlist, ...(store?.list('hidden') ?? [])].map(
        item => item.recordingMbid,
      ),
    );
    const songById = new Map(songs.map(song => [song.id, song]));
    const owned: Entry[] = [];
    const unowned: Entry[] = [];
    for (const item of connected ? getCachedRecommendations() : []) {
      if (taken.has(item.recordingMbid)) continue;
      const songId = find(item);
      const song = songId ? songById.get(songId) : undefined;
      if (song) owned.push({ type: 'owned', item, song });
      else unowned.push({ type: 'new', item });
    }
    return [
      { title: 'For you', data: owned },
      { title: 'Not in your library', data: unowned },
      {
        title: 'Wishlist',
        data: wishlist.map((item): Entry => ({ type: 'wish', item })),
      },
    ].filter(section => section.data.length > 0);
  }, [connected, find, songs, version]);

  const findIt = async (item: Recommendation) => {
    setSnackbar({ id: Date.now(), text: 'Searching MusicBrainz…' });
    const result = await findStoreLinks(item);
    setSnackbar(null);
    setLinks({ title: item.title, ...result });
  };

  const play = (song: Song) => {
    const owned = sections.flatMap(section =>
      section.data.flatMap(entry =>
        entry.type === 'owned' ? [entry.song] : [],
      ),
    );
    void playTrack(song.uri, {
      currentRoute,
      label: 'For you',
      queue: createQueueFromSongList(owned, song.uri),
    });
  };

  const save = (item: Recommendation) => {
    getDiscoverStore()?.save('wishlist', item, Date.now());
    notifyDiscover();
  };

  const remove = (item: Recommendation) => {
    getDiscoverStore()?.remove(item.recordingMbid);
    notifyDiscover();
  };

  const hide = (item: Recommendation) => {
    getDiscoverStore()?.save('hidden', item, Date.now());
    notifyDiscover();
    setSnackbar({
      id: Date.now(),
      text: `${item.title} hidden`,
      action: {
        label: 'Undo',
        onPress: () => {
          remove(item);
          setSnackbar(null);
        },
      },
    });
  };

  const note = !connected
    ? 'Connect ListenBrainz to see recommendations. Your wishlist is available offline.'
    : paused
      ? 'Sync is paused, so recommendations are not updated.'
      : failed
        ? 'Could not reach ListenBrainz. Try again later.'
        : !loading && sections.every(section => section.title === 'Wishlist')
          ? 'No recommendations yet. ListenBrainz creates them after you have some listening history.'
          : null;

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SectionList
        sections={sections}
        keyExtractor={entry => `${entry.type}:${entry.item.recordingMbid}`}
        stickySectionHeadersEnabled={false}
        refreshing={loading}
        onRefresh={connected && !paused ? () => void refresh(true) : undefined}
        contentContainerStyle={{
          paddingBottom: MINI_PLAYER_CLEARANCE + 24,
        }}
        ListHeaderComponent={
          note && sections.length === 0 ? (
            <EmptyState
              title="No recommendations"
              description={note}
              icon={{ ios: 'sparkles', android: 'explore', web: 'explore' }}
              action={
                connected ? undefined : (
                  <Button
                    label="Connect"
                    variant="filled"
                    onPress={() => router.push('/(settings)/listenbrainz')}
                  />
                )
              }
            />
          ) : note ? (
            <View className="gap-2 px-4 pt-2">
              <Text className="text-body-medium text-on-surface-variant">
                {note}
              </Text>
              {!connected ? (
                <View className="self-start">
                  <Button
                    label="Connect"
                    variant="filled"
                    onPress={() => router.push('/(settings)/listenbrainz')}
                  />
                </View>
              ) : null}
            </View>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <Text
            accessibilityRole="header"
            className="px-5 pt-6 pb-2 text-title-small font-semibold text-primary"
          >
            {section.title}
          </Text>
        )}
        renderItem={({ item: entry, index, section }) => (
          <Segment
            className={`mx-4 mb-0.5 ${index === 0 ? 'rounded-t-md3-lg' : ''} ${
              index === section.data.length - 1 ? 'rounded-b-md3-lg' : ''
            }`}
          >
            {entry.type === 'owned' ? (
              <Row
                dense
                title={entry.item.title}
                subtitle={entry.item.artist}
                artworkUri={
                  releaseById.get(entry.song.releaseId)?.artworkUri ?? null
                }
                icon={{
                  ios: 'music.note',
                  android: 'music_note',
                  web: 'music_note',
                }}
                iconColor={colors.onSurfaceVariant}
                rippleColor={rippleColor}
                onPress={() => play(entry.song)}
                onLongPress={() => hide(entry.item)}
              />
            ) : (
              <View className="px-4 py-3">
                <Text
                  numberOfLines={1}
                  className="text-body-large text-on-surface"
                >
                  {entry.item.title}
                </Text>
                <Text
                  numberOfLines={1}
                  className="text-body-medium text-on-surface-variant"
                >
                  {[entry.item.artist, entry.item.year]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View className="mt-1 flex-row items-start justify-between">
                  <View className="items-center">
                    <Button
                      label="Find it"
                      variant="tonal"
                      onPress={() => void findIt(entry.item)}
                    />
                    <Text className="mt-0.5 text-label-small text-on-surface-variant">
                      Searches MusicBrainz
                    </Text>
                  </View>
                  {entry.type === 'new' ? (
                    <View className="flex-row">
                      <Button
                        label="Not interested"
                        onPress={() => hide(entry.item)}
                      />
                      <Button label="Save" onPress={() => save(entry.item)} />
                    </View>
                  ) : (
                    <Button label="Remove" onPress={() => remove(entry.item)} />
                  )}
                </View>
              </View>
            )}
          </Segment>
        )}
      />
      <ActionSheet
        visible={links !== null}
        title={links?.title}
        message={
          links?.failed
            ? 'MusicBrainz could not be reached. These still work.'
            : 'Opens in your browser.'
        }
        options={links?.links.map(link => link.label) ?? []}
        onSelect={index => {
          const link = links?.links[index];
          setLinks(null);
          if (link) void Linking.openURL(link.url);
        }}
        onCancel={() => setLinks(null)}
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </View>
  );
}
