import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { formatDuration } from '@/lib/format';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import { Text, View } from 'react-native';
import { LastPlayedLabel } from './LastPlayedLabel';
import { Row } from './Row';

type SongRowProps = {
  title: string;
  subtitle: string;
  artworkUri: string | null;
  onPress: () => void;
  onLongPress?: () => void;
  iconColor: string;
  rippleColor: string;
  durationSeconds?: number | null;
  lastPlayedAt?: number | null;
  highlighted?: boolean;
  focused?: boolean;
  dragHandle?: ReactNode;
  onLayout?: ComponentProps<typeof Row>['onLayout'];
};

export function SongRow({
  durationSeconds,
  lastPlayedAt,
  highlighted = false,
  focused = false,
  dragHandle,
  ...props
}: SongRowProps) {
  const { colors } = useMaterialTheme();
  const trailingColor = highlighted
    ? colors.onSecondaryContainer
    : colors.onSurfaceVariant;
  const hasInfo =
    highlighted || lastPlayedAt != null || durationSeconds != null;
  const hasTrailing = hasInfo || dragHandle != null;

  return (
    <Row
      {...props}
      highlighted={highlighted}
      focused={focused}
      dense
      trailing={
        hasTrailing ? (
          <View className="ml-3 flex-row items-center gap-2">
            {highlighted ? (
              <SymbolView
                name={{
                  ios: 'waveform',
                  android: 'graphic_eq',
                  web: 'graphic_eq',
                }}
                size={16}
                tintColor={trailingColor}
              />
            ) : null}
            {lastPlayedAt != null ? (
              <LastPlayedLabel
                timestamp={lastPlayedAt}
                highlighted={highlighted}
                inline
              />
            ) : durationSeconds != null ? (
              <Text
                className={`text-label-medium ${
                  highlighted
                    ? 'text-on-secondary-container'
                    : 'text-on-surface-variant'
                }`}
              >
                {formatDuration(durationSeconds)}
              </Text>
            ) : null}
            {dragHandle}
          </View>
        ) : undefined
      }
      icon={{ ios: 'music.note', android: 'music_note', web: 'music_note' }}
    />
  );
}
