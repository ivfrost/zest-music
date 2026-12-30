import { ConsentDialog } from '@/components/ConsentDialog';
import RowSeparator from '@/components/RowSeparator';
import { useDownloadedLyricsCount } from '@/hooks/useDownloadedLyricsCount';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { usePreferences } from '@/hooks/usePreferences';
import {
  deleteDownloadedLyrics,
  lyricsDownloader,
} from '@/lib/lyrics/download';
import type { DownloadState } from '@/lib/lyrics/downloader';
import { LRCLIB_CONSENT_PARAGRAPHS } from '@/lib/privacyNotices';
import { router } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';

function describe({ status, done, total }: DownloadState): string {
  switch (status) {
    case 'running':
      return `Checking songs: ${done} of ${total}`;
    case 'waiting':
      return `Waiting before trying again: ${done} of ${total}`;
    case 'offline':
      return 'Waiting for a connection';
    case 'failed':
      return 'LRCLIB is not answering. Tries again when the app restarts.';
    case 'idle':
      return 'Up to date';
  }
}

export function LyricsSettings() {
  const { preferences, updatePreferences } = usePreferences();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const [asking, setAsking] = useState(false);
  const state = useSyncExternalStore(
    lyricsDownloader.subscribe,
    lyricsDownloader.state,
  );
  const enabled = preferences.downloadLyrics;
  const downloaded = useDownloadedLyricsCount();

  const confirmDelete = () =>
    Alert.alert(
      'Delete downloaded lyrics?',
      'The download is switched off. Lyrics from your files stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await updatePreferences({ downloadLyrics: false });
              await deleteDownloadedLyrics();
            })().catch(error =>
              console.warn('[Lyrics] Could not delete downloads:', error),
            );
          },
        },
      ],
    );

  return (
    <View className="overflow-hidden rounded-md3-xl bg-surface-container">
      <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
        <View className="flex-1">
          <Text className="text-body-large text-on-surface">
            Download synced lyrics
          </Text>
          <Text className="mt-0.5 text-body-medium text-on-surface-variant">
            {enabled ? describe(state) : 'Off by default. Uses LRCLIB.'}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Download synced lyrics"
          value={enabled}
          onValueChange={value => {
            if (value) {
              setAsking(true);
              return;
            }
            void lyricsDownloader.stop();
            void updatePreferences({ downloadLyrics: false });
          }}
          trackColor={{ false: colors.outlineVariant, true: colors.primary }}
          thumbColor={enabled ? colors.onPrimary : colors.outline}
          ios_backgroundColor={colors.outlineVariant}
        />
      </View>
      {downloaded > 0 ? (
        <>
          <RowSeparator dividerColor={dividerColor} />
          <Pressable
            accessibilityRole="button"
            android_ripple={{ color: rippleColor }}
            onPress={confirmDelete}
            className="min-h-[56px] justify-center px-4 py-2"
          >
            <Text className="text-body-large text-on-surface">
              Delete downloaded lyrics ({downloaded})
            </Text>
          </Pressable>
        </>
      ) : null}

      <ConsentDialog
        visible={asking}
        title="Download synced lyrics?"
        paragraphs={LRCLIB_CONSENT_PARAGRAPHS}
        confirmLabel="Turn on"
        onClose={() => setAsking(false)}
        onDetails={() => {
          setAsking(false);
          router.push('/(settings)/privacy');
        }}
        onConfirm={() => {
          setAsking(false);
          lyricsDownloader.reset();
          void updatePreferences({ downloadLyrics: true });
        }}
      />
    </View>
  );
}
