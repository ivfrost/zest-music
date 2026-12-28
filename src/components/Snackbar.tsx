import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';

const SNACKBAR_DURATION_MS = 2500;

/** Carries an id so repeating the same text still restarts the timer. */
export interface SnackbarMessage {
  id: number;
  text: string;
}

type SnackbarProps = {
  message: SnackbarMessage | null;
  onDismiss: () => void;
};

/** Transient message above the mini player. Auto-dismisses. */
export function Snackbar({ message, onDismiss }: SnackbarProps) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!message) return;

    const timer = setTimeout(
      () => onDismissRef.current(),
      SNACKBAR_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;

  return (
    <View pointerEvents="none" style={styles.container}>
      <View
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        className="rounded-md3-xs bg-inverse-surface px-4 py-3"
        style={styles.card}
      >
        <Text
          numberOfLines={2}
          className="text-body-medium text-inverse-on-surface"
        >
          {message.text}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: MINI_PLAYER_CLEARANCE,
    alignItems: 'center',
    zIndex: 200,
  },
  card: {
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
});
