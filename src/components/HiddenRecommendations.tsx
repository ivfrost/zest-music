import { PressableScale } from '@/components/PressableScale';
import { useDiscoverVersion } from '@/hooks/useDiscover';
import { getDiscoverStore, notifyDiscover } from '@/lib/discover/service';
import { Text, View } from 'react-native';

/** Settings section; renders nothing until something is hidden. */
export function HiddenRecommendations() {
  useDiscoverVersion();
  const hidden = getDiscoverStore()?.list('hidden') ?? [];
  if (hidden.length === 0) return null;

  return (
    <View className="gap-2">
      <Text
        accessibilityRole="header"
        className="px-1 text-title-small font-semibold text-primary"
      >
        Hidden recommendations
      </Text>
      <View className="rounded-md3-xl bg-surface-container py-1">
        {hidden.map(item => (
          <View
            key={item.recordingMbid}
            className="min-h-14 flex-row items-center gap-2 px-4"
          >
            <Text
              numberOfLines={1}
              className="flex-1 text-body-large text-on-surface"
            >
              {item.title} · {item.artist}
            </Text>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`Restore ${item.title}`}
              onPress={() => {
                getDiscoverStore()?.remove(item.recordingMbid);
                notifyDiscover();
              }}
              className="min-h-12 justify-center px-2"
            >
              <Text className="text-label-large font-semibold text-primary">
                Restore
              </Text>
            </PressableScale>
          </View>
        ))}
      </View>
    </View>
  );
}
