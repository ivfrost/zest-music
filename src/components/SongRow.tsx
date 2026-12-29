import type { ComponentProps } from 'react';
import { Text } from 'react-native';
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
  onLayout?: ComponentProps<typeof Row>['onLayout'];
};

export function SongRow({
  durationSeconds,
  lastPlayedAt,
  highlighted = false,
  ...props
}: SongRowProps) {
  return (
    <Row
      {...props}
      dense
      highlighted={highlighted}
      trailing={
        lastPlayedAt != null ? (
          <LastPlayedLabel timestamp={lastPlayedAt} />
        ) : durationSeconds != null ? (
          <Text className="ml-3 text-body-medium text-on-surface-variant opacity-70">
            {formatDuration(durationSeconds)}
          </Text>
        ) : undefined
      }
      icon={{ ios: 'music.note', android: 'music_note', web: 'music_note' }}
    />
  );
}
