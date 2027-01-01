import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { Stack } from 'expo-router';

export default function SettingsLayout() {
  const { colors } = useMaterialTheme();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.onBackground,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
      <Stack.Screen
        name="listenbrainz/index"
        options={{ title: 'ListenBrainz' }}
      />
      <Stack.Screen name="listenbrainz/sent" options={{ title: 'Sent' }} />
      <Stack.Screen
        name="untagged/index"
        options={{ title: 'Untagged songs' }}
      />
      <Stack.Screen name="licenses/index" options={{ title: 'Licenses' }} />
      <Stack.Screen name="privacy/index" options={{ title: 'Privacy' }} />
    </Stack>
  );
}
