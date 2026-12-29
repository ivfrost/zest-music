import { Text } from 'react-native';
import { formatRelativeTime } from '@/lib/format';

type LastPlayedLabelProps = {
  timestamp: number;
};

export function LastPlayedLabel({ timestamp }: LastPlayedLabelProps) {
  return (
    <Text
      numberOfLines={1}
      className="ml-3 text-body-medium text-on-surface-variant opacity-70"
    >
      {formatRelativeTime(timestamp)}
    </Text>
  );
}
