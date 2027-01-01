import type { ReactNode } from 'react';
import { Text, View, type ViewProps } from 'react-native';

/**
 * Material 3 Expressive segmented list: 2 dp between segments, 16 dp corners
 * outside and 4 dp inside. The group clips its ends, so hidden or conditional
 * segments never leave the wrong corners behind.
 */
export function SegmentGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <View>
      {title ? (
        <Text
          accessibilityRole="header"
          className="mb-2 px-1 text-title-small font-semibold text-primary"
        >
          {title}
        </Text>
      ) : null}
      <View className="overflow-hidden rounded-md3-lg" style={{ gap: 2 }}>
        {children}
      </View>
    </View>
  );
}

export function Segment({ className = '', ...props }: ViewProps) {
  return (
    <View
      {...props}
      className={`overflow-hidden rounded-md3-xs bg-surface-container ${className}`}
    />
  );
}
