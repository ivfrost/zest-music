import { Text } from 'react-native';

/** The one-line message a library list shows when it has nothing to list. */
export function ListEmptyText({ children }: { children: string }) {
  return <Text className="p-6 text-on-surface-variant">{children}</Text>;
}
