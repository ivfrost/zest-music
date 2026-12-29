import { ICON_SIZES } from '@/hooks/materialPalette';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: SymbolViewProps['name'];
  action?: ReactNode;
};

/** Quiet centered message for empty lists and search results. */
export function EmptyState({
  title,
  description,
  icon,
  action,
}: EmptyStateProps) {
  const { colors } = useMaterialTheme();

  return (
    <View className="items-center px-8 py-10">
      {icon ? (
        <View className="mb-4 h-16 w-16 items-center justify-center rounded-md3-2xl bg-surface-container-high">
          <SymbolView
            name={icon}
            size={ICON_SIZES.large}
            tintColor={colors.onSurfaceVariant}
          />
        </View>
      ) : null}
      <Text className="text-center text-title-large font-semibold text-on-surface">
        {title}
      </Text>
      {description ? (
        <Text className="mt-1 text-center text-body-medium text-on-surface-variant">
          {description}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: 20 }}>{action}</View> : null}
    </View>
  );
}
