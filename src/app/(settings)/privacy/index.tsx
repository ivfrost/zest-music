import { emitListeningEvent } from '@/audio/listeningEvents';
import { BackupButtons } from '@/components/BackupButtons';
import { CenteredDialog } from '@/components/CenteredDialog';
import { PressableScale } from '@/components/PressableScale';
import {
  clearListeningHistory,
  isPrivateStorageAvailable,
} from '@/db/privateDb';
import { useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import { resetSessionPlayStats } from '@/lib/playStats';
import {
  LISTENING_DATA_PRIVACY_TEXT,
  PRIVACY_SERVICE_NOTICES,
} from '@/lib/privacyNotices';
import * as Linking from 'expo-linking';
import { type ReactNode, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const METABRAINZ_PROFILE_URL = 'https://metabrainz.org/profile';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text
        accessibilityRole="header"
        className="mb-2 px-1 text-title-small font-semibold text-primary"
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function PrivacyScreen() {
  const { vars: themeVars, rippleColor } = useMaterialTheme();
  const { reloadLibrary } = useMusicLocations();
  const { resetSimilarQueueState } = useAudioActions();
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [cleared, setCleared] = useState(false);
  const storageAvailable = isPrivateStorageAvailable();

  const clearHistory = () => {
    if (!storageAvailable) return;
    clearListeningHistory();
    // Also stops an upload that is already running.
    getListenBrainz()?.clearListens();
    resetSessionPlayStats();
    resetSimilarQueueState();
    emitListeningEvent('historyCleared');
    setConfirmVisible(false);
    setCleared(true);
    void reloadLibrary().catch(error =>
      console.warn('[Listening] Could not reload library after clear', error),
    );
  };

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <ScrollView contentContainerClassName="px-4 py-4 pb-10">
          <View className="gap-6">
            <View className="rounded-md3-xl bg-surface-container p-4">
              <Text className="text-body-large text-on-surface">
                Works offline, with no account. No ads, tracking or crash
                reports.
              </Text>
              <Text className="mt-2 text-body-medium text-on-surface-variant">
                Nothing is sent unless you turn it on or ask for it. Any service
                you contact sees your IP address.
              </Text>
            </View>

            <Section title="Network features">
              <View className="gap-3">
                {PRIVACY_SERVICE_NOTICES.map(notice => (
                  <View
                    key={notice.id}
                    className="rounded-md3-xl bg-surface-container p-4"
                  >
                    <Text className="text-body-large text-on-surface">
                      {notice.title}
                    </Text>
                    <Text className="mt-1 text-body-medium text-on-surface-variant">
                      {notice.trigger}
                    </Text>
                    <Text className="mt-2 text-body-medium text-on-surface">
                      Sent to: {notice.service}
                    </Text>
                    <Text className="mt-1 text-body-medium text-on-surface-variant">
                      {notice.sent}
                    </Text>
                    {notice.id === 'listenbrainz' ? (
                      <PressableScale
                        accessibilityRole="link"
                        accessibilityLabel="Delete your account on MetaBrainz"
                        onPress={() =>
                          void Linking.openURL(METABRAINZ_PROFILE_URL)
                        }
                        className="mt-1 min-h-12 justify-center self-start"
                      >
                        <Text className="text-label-large font-semibold text-primary">
                          Delete your account on MetaBrainz
                        </Text>
                      </PressableScale>
                    ) : null}
                  </View>
                ))}
              </View>
            </Section>

            <Section title="Your data">
              <View className="rounded-md3-xl bg-surface-container p-4">
                <Text className="text-body-medium text-on-surface-variant">
                  {LISTENING_DATA_PRIVACY_TEXT}
                </Text>
              </View>

              {storageAvailable ? <BackupButtons /> : null}

              {storageAvailable ? (
                <View className="mt-3 overflow-hidden rounded-md3-full">
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel="Clear listening history"
                    onPress={() => setConfirmVisible(true)}
                    android_ripple={{ color: rippleColor }}
                    className="min-h-12 w-full items-center justify-center rounded-md3-full bg-error-container px-5"
                  >
                    <Text className="text-label-large font-medium text-on-error-container">
                      Clear listening history
                    </Text>
                  </PressableScale>
                </View>
              ) : null}
              {cleared ? (
                <Text className="mt-2 px-1 text-body-medium text-on-surface-variant">
                  Listening history cleared.
                </Text>
              ) : null}
            </Section>
          </View>
        </ScrollView>
      </SafeAreaView>

      <CenteredDialog
        visible={confirmVisible}
        title="Clear listening history?"
        onClose={() => setConfirmVisible(false)}
      >
        <View className="px-6 pb-6">
          <Text className="text-body-medium text-on-surface-variant">
            This erases your play history and counts for good. Favorites and
            playlists stay. Anything already on ListenBrainz stays there.
          </Text>
          <View className="mt-3 flex-row justify-end gap-2">
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              onPress={() => setConfirmVisible(false)}
              android_ripple={{ color: rippleColor }}
              className="min-h-12 items-center justify-center rounded-md3-full px-4"
            >
              <Text className="text-label-large font-semibold text-primary">
                Cancel
              </Text>
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Clear history"
              onPress={clearHistory}
              android_ripple={{ color: rippleColor }}
              className="min-h-12 items-center justify-center overflow-hidden rounded-md3-full bg-error px-5"
            >
              <Text className="text-label-large font-semibold text-on-error">
                Clear history
              </Text>
            </PressableScale>
          </View>
        </View>
      </CenteredDialog>
    </View>
  );
}
