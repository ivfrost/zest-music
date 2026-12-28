import type { ComponentProps } from 'react';
import { Text } from 'react-native';
import { formatDuration } from '@/lib/format';
import { Row } from './Row';

export const SONG_ROW_SEPARATOR_INSET = 80;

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
};

export function SongRow({ durationSeconds, ...props }: SongRowProps) {
  return (
    <Row
      {...props}
      dense
      trailing={
        durationSeconds != null ? (
          <Text className="ml-3 text-body-medium text-on-surface-variant opacity-70">
            {formatDuration(durationSeconds)}
          </Text>
        ) : undefined
      }
      icon={{ ios: 'music.note', android: 'music_note', web: 'music_note' }}
    />
  );
}
