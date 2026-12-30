import { initializeListeningData } from '@/db/listeningBootstrap';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { sanitizeStoredLibrarySnapshot } from '@/lib/librarySnapshot';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { type PropsWithChildren, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

/**
 * Runs once inside SQLiteProvider: opens the private DB, finalizes stale
 * sessions, and moves legacy counters out of the backed-up library DB before
 * screens read listening stats.
 */
export function ListeningBootstrap({ children }: PropsWithChildren) {
  const sqlite = useSQLiteContext();
  const db = useMemo(() => drizzle(sqlite), [sqlite]);
  const { colors } = useMaterialTheme();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void initializeListeningData(db)
      .then(initialized => {
        if (initialized) return sanitizeStoredLibrarySnapshot();
        return undefined;
      })
      .catch(error => {
        console.warn('[Listening] Could not initialize listening data', error);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [db]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return <>{children}</>;
}
