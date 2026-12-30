import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { Stack } from 'expo-router';

export default function PlaylistsLayout() {
  const { colors } = useMaterialTheme();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.onBackground,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="discover" options={{ title: 'Discover' }} />
      <Stack.Screen name="[id]" options={{ title: 'Playlist' }} />
    </Stack>
  );
}
