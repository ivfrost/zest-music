import { AudioProvider } from '@/audio/AudioProvider';
import { ListenBrainzSync } from '@/audio/ListenBrainzSync';
import { ListeningBootstrap } from '@/audio/ListeningBootstrap';
import { ListeningSync } from '@/audio/ListeningSync';
import { LyricsDownloadSync } from '@/audio/LyricsDownloadSync';
import { PlaybackNotificationSync } from '@/audio/PlaybackNotificationSync';
import { SimilarQueueSync } from '@/audio/SimilarQueueSync';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useDrizzleStudio } from 'expo-drizzle-studio-plugin';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import {
  type SQLiteDatabase,
  SQLiteProvider,
  openDatabaseSync,
  useSQLiteContext,
} from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { Suspense, useEffect, useMemo } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import migrations from '../../drizzle/migrations';
import './global.css';
import { WaitingFavoritesSync } from '@/components/WaitingFavoritesSync';
import { MusicLocationsProvider } from '@/context/MusicLocationContext';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { SYMBOL_FONTS } from '@/lib/symbolWeights';
import { spacing } from '@/theme';

const DB_NAME = 'zestmusic';

/**
 * SQLite keeps foreign keys disabled on every new connection, so the schema's
 * ON DELETE CASCADE clauses are inert until this runs. It must be set per
 * connection. The migration connection does not use it.
 */
async function enableForeignKeys(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA foreign_keys = ON');
}

function DrizzleStudioBridge() {
  useDrizzleStudio(useSQLiteContext());
  return null;
}

export default function RootLayout() {
  const { colors: themeColors, vars: themeVars } = useMaterialTheme();
  const backgroundColor = themeColors.background;
  const db = useMemo(() => drizzle(openDatabaseSync(DB_NAME)), []);
  const { success: dbMigrateSuccess, error: dbMigrateError } = useMigrations(
    db,
    {
      ...migrations,
      journal: { entries: [] },
    },
  );

  const [fontsLoaded, fontError] = useFonts(SYMBOL_FONTS);

  // Keeps the native window behind React in step with the theme, including dark mode.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(backgroundColor);
  }, [backgroundColor]);

  if (dbMigrateError) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: spacing.xxl,
          backgroundColor,
        }}
      >
        <Text style={{ color: themeColors.onBackground }}>
          Could not migrate the database.
        </Text>
        {__DEV__ ? (
          <Text style={{ color: themeColors.onBackground }}>
            {dbMigrateError.message}
          </Text>
        ) : (
          <Text style={{ color: themeColors.onBackground }}>
            Please restart the app. If the problem persists, reinstall it.
          </Text>
        )}
      </View>
    );
  }

  if (!dbMigrateSuccess || (!fontsLoaded && !fontError)) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor,
        }}
      >
        <ActivityIndicator color={themeColors.primary} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Suspense>
        <AudioProvider>
          <SQLiteProvider
            databaseName={DB_NAME}
            options={{ enableChangeListener: true }}
            onInit={enableForeignKeys}
            useSuspense
          >
            {__DEV__ && <DrizzleStudioBridge />}
            <ListeningBootstrap>
              <MusicLocationsProvider>
                <ListeningSync />
                <LyricsDownloadSync />
                <ListenBrainzSync />
                <SimilarQueueSync />
                <WaitingFavoritesSync />
                <PlaybackNotificationSync />
                <StatusBar style="auto" />
                {/* Keeps the Material palette available to every route. */}
                <View style={[themeVars, { flex: 1 }]}>
                  <Stack
                    id={'root'}
                    screenOptions={{ contentStyle: { backgroundColor } }}
                  >
                    <Stack.Screen
                      name="(tabs)"
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen
                      name="(settings)"
                      options={{ headerShown: false }}
                    />
                  </Stack>
                </View>
              </MusicLocationsProvider>
            </ListeningBootstrap>
          </SQLiteProvider>
        </AudioProvider>
      </Suspense>
    </GestureHandlerRootView>
  );
}
