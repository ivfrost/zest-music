import { formatRelativeTime } from '@/lib/format';
import { Text } from 'react-native';

type LastPlayedLabelProps = {
  timestamp: number;
  highlighted?: boolean;
  inline?: boolean;
};

export function LastPlayedLabel({
  timestamp,
  highlighted = false,
  inline = false,
}: LastPlayedLabelProps) {
  return (
    <Text
      numberOfLines={1}
      className={`${inline ? '' : 'ml-3 '}text-body-medium ${
        highlighted
          ? 'text-on-secondary-container'
          : 'text-on-surface-variant opacity-70'
      }`}
    >
      {formatRelativeTime(timestamp)}
    </Text>
  );
}
