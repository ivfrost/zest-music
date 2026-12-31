import type { ReactNode } from 'react';
import {
  Pressable,
  type PressableProps,
  View,
  type ViewStyle,
} from 'react-native';

import {
  BUTTON_BACKING,
  BUTTON_SIZE,
  PRESSED,
  TOUCH_SIZE,
} from './overlayButtons';

/** A small button or pill over the artwork, with a full-size touch area. */
export function OverlayButton({
  children,
  color = BUTTON_BACKING,
  dimmed,
  round,
  style,
  ...press
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  color?: string;
  dimmed?: boolean;
  /** A circle for a lone icon, instead of a padded pill. */
  round?: boolean;
  /** Places the touch area. */
  style: ViewStyle;
}) {
  return (
    // Plain styles only: class names beside them are lost.
    <Pressable
      accessibilityRole="button"
      {...press}
      style={{
        ...style,
        height: TOUCH_SIZE,
        minWidth: TOUCH_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {({ pressed }) => (
        <View
          style={{
            height: BUTTON_SIZE,
            width: round ? BUTTON_SIZE : undefined,
            paddingHorizontal: round ? 0 : 12,
            borderRadius: BUTTON_SIZE / 2,
            overflow: 'hidden',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: color,
            opacity: dimmed ? 0.5 : 1,
          }}
        >
          {pressed ? (
            <View
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: PRESSED,
              }}
            />
          ) : null}
          {children}
        </View>
      )}
    </Pressable>
  );
}
