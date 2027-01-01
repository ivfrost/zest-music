import { IconButton } from '@/components/IconButton';
import { PressableScale } from '@/components/PressableScale';
import { useBackgroundNames } from '@/hooks/useBackgroundNames';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { usePreferences } from '@/hooks/usePreferences';
import { MINI_PLAYER_CLEARANCE, TAB_BAR_HEIGHT } from '@/lib/layout';
import { inputOf, readCheck } from '@/lib/names/checks';
import { readNames } from '@/lib/names/library';
import { shouldRemind } from '@/lib/names/pace';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

async function readSeen(): Promise<Set<string>> {
  const json = await storage.getItem(STORAGE_KEYS.untaggedSeen);
  return new Set(json ? (JSON.parse(json) as string[]) : []);
}

/**
 * Suggests a review when the app opens, at most once a week, and only once
 * matches are waiting. Lookups themselves run quietly.
 */
export function UntaggedCard() {
  const { songs } = useMusicLocations();
  const db = useLibraryDatabase();
  const insets = useSafeAreaInsets();
  const { preferences } = usePreferences();
  const enabled = preferences.musicBrainzLookup;
  const [fresh, setFresh] = useState<string[]>([]);

  useBackgroundNames();
  /** Only what was ready at launch is suggested, never mid-session. */
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current || !enabled || songs.length === 0) return;
    asked.current = true;
    void Promise.all([
      readNames(db),
      readSeen(),
      storage.getItem(STORAGE_KEYS.untaggedRemindedAt),
    ])
      .then(([{ suggestions }, seen, remindedAt]) => {
        if (!shouldRemind(Date.now(), remindedAt ? Number(remindedAt) : null)) {
          return;
        }
        setFresh(
          suggestions
            .filter(
              row =>
                !seen.has(row.uri) &&
                readCheck(row.uri, inputOf(row, false))?.found,
            )
            .map(row => row.uri),
        );
      })
      .catch(() => console.warn('[Names] Could not count untagged songs'));
  }, [db, enabled, songs]);

  if (fresh.length === 0) return null;

  const dismiss = () => {
    setFresh([]);
    void storage.setItem(STORAGE_KEYS.untaggedRemindedAt, String(Date.now()));
    void readSeen().then(seen =>
      storage.setItem(
        STORAGE_KEYS.untaggedSeen,
        JSON.stringify([...seen, ...fresh]),
      ),
    );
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
        <View className="flex-row items-center gap-2">
          <Text className="flex-1 text-body-large text-on-surface">
            {fresh.length === 1
              ? '1 song has a name ready to review'
              : `${fresh.length} songs have names ready to review`}
          </Text>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Review"
            onPress={() => {
              dismiss();
              router.push('/(settings)/untagged');
            }}
            className="min-h-12 justify-center rounded-md3-full bg-primary px-5"
          >
            <Text className="text-label-large font-semibold text-on-primary">
              Review
            </Text>
          </PressableScale>
          <IconButton
            icon={{ ios: 'xmark', android: 'close', web: 'close' }}
            accessibilityLabel="Dismiss"
            onPress={dismiss}
            size={40}
          />
        </View>
      </View>
    </View>
  );
}
