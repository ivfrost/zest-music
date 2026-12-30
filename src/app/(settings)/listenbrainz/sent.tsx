import { useListenBrainzStatus } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import * as Linking from 'expo-linking';
import { Pressable, SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type Entry = { key: string; title: string; detail: string };

/** What has been uploaded, read from this device. Makes no request. */
export default function SentScreen() {
  const { vars: themeVars, rippleColor } = useMaterialTheme();
  const status = useListenBrainzStatus();
  const sent = getListenBrainz()?.sentItems();
  const username = status?.username;

  const sections: { title: string; data: Entry[] }[] = [
    {
      title: 'Favorites',
      data: (sent?.favorites ?? []).map((item, index) => ({
        key: `f${index}`,
        title: item.title,
        detail: item.score === 1 ? item.artist : `${item.artist} · Unfavorited`,
      })),
    },
    {
      title: 'Listens',
      data: (sent?.listens ?? []).map((item, index) => ({
        key: `l${index}`,
        title: item.title,
        detail: `${item.artist} · ${new Date(item.startedAtMs).toLocaleString()}`,
      })),
    },
  ].filter(section => section.data.length > 0);

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <SectionList
          sections={sections}
          keyExtractor={entry => entry.key}
          stickySectionHeadersEnabled={false}
          contentContainerClassName="px-4 pb-10"
          ListHeaderComponent={
            username ? (
              <View className="mt-4 overflow-hidden rounded-md3-full">
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    void Linking.openURL(
                      `https://listenbrainz.org/user/${encodeURIComponent(username)}/`,
                    )
                  }
                  android_ripple={{ color: rippleColor }}
                  className="min-h-12 items-center justify-center rounded-md3-full bg-surface-container-high px-5"
                >
                  <Text className="text-label-large font-semibold text-primary">
                    View on ListenBrainz
                  </Text>
                </Pressable>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <Text className="pt-4 text-body-medium text-on-surface-variant">
              Nothing has been sent yet.
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              className="px-1 pt-4 pb-2 text-title-small font-semibold text-primary"
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item, index, section }) => (
            <View
              className={`bg-surface-container p-4 ${
                index === 0 ? 'rounded-t-md3-xl' : 'mt-0.5'
              } ${index === section.data.length - 1 ? 'rounded-b-md3-xl' : ''}`}
            >
              <Text
                numberOfLines={1}
                className="text-body-large text-on-surface"
              >
                {item.title}
              </Text>
              <Text
                numberOfLines={1}
                className="mt-1 text-body-medium text-on-surface-variant"
              >
                {item.detail}
              </Text>
            </View>
          )}
        />
      </SafeAreaView>
    </View>
  );
}
