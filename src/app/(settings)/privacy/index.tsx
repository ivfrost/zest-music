import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { PRIVACY_SERVICE_NOTICES } from '@/lib/privacyNotices';
import { type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text className="mb-2 px-1 text-body-medium font-medium text-on-surface-variant">
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function PrivacyScreen() {
  const { vars: themeVars } = useMaterialTheme();

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <ScrollView contentContainerClassName="px-4 py-4 pb-10">
          <View className="gap-6">
            <View className="rounded-md3-xl bg-surface-container p-4">
              <Text className="text-body-large text-on-surface">
                Zest Music works offline with no account. There are no
                analytics, ads, tracking, or crash reporting.
              </Text>
              <Text className="mt-2 text-body-medium text-on-surface-variant">
                Nothing is sent from your device unless you turn on a network
                feature. Every network request exposes your IP address to the
                service it contacts.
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
                  </View>
                ))}
              </View>
            </Section>

            <Section title="Stored on this device">
              <View className="rounded-md3-xl bg-surface-container p-4">
                <Text className="text-body-medium text-on-surface-variant">
                  Your library index, playlists and Favorites stay on this
                  device. No listening data is sent anywhere. You can turn
                  artist image lookups on or off in Settings.
                </Text>
              </View>
            </Section>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
