import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { formatDuration } from '@/lib/format';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';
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
  onLayout?: ComponentProps<typeof Row>['onLayout'];
  highlighted?: boolean;
};

export function SongRow({
  durationSeconds,
  highlighted = false,
  ...props
}: SongRowProps) {
  const { colors } = useMaterialTheme();
  const trailingColor = highlighted
    ? colors.onSecondaryContainer
    : colors.onSurfaceVariant;

  return (
    <Row
      {...props}
      highlighted={highlighted}
      dense
      trailing={
        highlighted || durationSeconds != null ? (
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
            {durationSeconds != null ? (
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
          </View>
        ) : undefined
      }
      icon={{ ios: 'music.note', android: 'music_note', web: 'music_note' }}
    />
  );
}
