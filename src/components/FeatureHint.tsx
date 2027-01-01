import { PressableScale } from '@/components/PressableScale';
import { useAudio } from '@/hooks/useAudio';
import { usePreferences } from '@/hooks/usePreferences';
import { nextHint } from '@/lib/hints';
import { MINI_PLAYER_CLEARANCE, TAB_BAR_HEIGHT } from '@/lib/layout';
import { usePlayerCovering } from '@/lib/playerCover';
import { loadPreferences } from '@/lib/preferences';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Points out a hidden gesture once music plays. Each hint shows until it is
 * dismissed, and at most one is dismissed per app launch.
 */
export function FeatureHint() {
  const { isPlaying } = useAudio();
  const { preferences, updatePreferences } = usePreferences();
  const covered = usePlayerCovering();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  // Defaults stand in until the saved values load.
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    void loadPreferences().then(() => setReady(true));
  }, []);
  useEffect(() => {
    if (isPlaying) setStarted(true);
  }, [isPlaying]);

  const hint = nextHint(preferences.seenHints, pathname);
  if (!ready || !started || done || covered || !hint) return null;

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0 px-3"
      style={{
        paddingBottom: insets.bottom + TAB_BAR_HEIGHT + MINI_PLAYER_CLEARANCE,
      }}
    >
      <View className="rounded-md3-xl bg-surface-container-highest p-4">
        <Text className="text-title-medium font-semibold text-on-surface">
          {hint.title}
        </Text>
        <Text className="text-body-medium text-on-surface-variant">
          {hint.text}
        </Text>
        <View className="mt-2 flex-row justify-end">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Got it"
            onPress={() => {
              setDone(true);
              void updatePreferences({
                seenHints: [...preferences.seenHints, hint.id],
              });
            }}
            className="min-h-12 justify-center rounded-md3-full px-5"
          >
            <Text className="text-label-large font-semibold text-primary">
              Got it
            </Text>
          </PressableScale>
        </View>
      </View>
    </View>
  );
}
