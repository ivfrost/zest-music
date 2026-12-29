import type { ComponentProps, ReactNode } from 'react';
import { Text, View } from 'react-native';
import { formatDuration } from '@/lib/format';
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
  dragHandle?: ReactNode;
  onLayout?: ComponentProps<typeof Row>['onLayout'];
};

export function SongRow({
  durationSeconds,
  lastPlayedAt,
  highlighted = false,
  dragHandle,
  ...props
}: SongRowProps) {
  const trailing =
    dragHandle != null ? (
      <View className="ml-2 flex-row items-center">
        {lastPlayedAt != null ? (
          <LastPlayedLabel timestamp={lastPlayedAt} />
        ) : durationSeconds != null ? (
          <Text className="text-body-medium text-on-surface-variant opacity-70">
            {formatDuration(durationSeconds)}
          </Text>
        ) : null}
        {dragHandle}
      </View>
    ) : lastPlayedAt != null ? (
      <LastPlayedLabel timestamp={lastPlayedAt} />
    ) : durationSeconds != null ? (
      <Text className="ml-3 text-body-medium text-on-surface-variant opacity-70">
        {formatDuration(durationSeconds)}
      </Text>
    ) : undefined;

  return (
    <Row
      {...props}
      dense
      highlighted={highlighted}
      trailing={trailing}
      icon={{ ios: 'music.note', android: 'music_note', web: 'music_note' }}
    />
  );
}
