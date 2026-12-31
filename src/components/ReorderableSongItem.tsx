import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { useRef } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SongRow } from './SongRow';

const DRAG_ICON = {
  ios: 'line.3.horizontal',
  android: 'drag_handle',
  web: 'drag_handle',
} as const;

const DRAG_DELAY_MS = 140;

type ReorderableSongItemProps = {
  index: number;
  count: number;
  title: string;
  subtitle: string;
  artworkUri: string | null;
  durationSeconds?: number | null;
  highlighted?: boolean;
  iconColor: string;
  rippleColor: string;
  background: string;
  dragFrom: SharedValue<number>;
  dragTo: SharedValue<number>;
  dragY: SharedValue<number>;
  dragPitch: SharedValue<number>;
  onDragStart: (index: number) => void;
  onDragEnd: (from: number, to: number) => void;
  onPress: () => void;
  onLongPress?: () => void;
  onLayout?: ComponentProps<typeof SongRow>['onLayout'];
};

export function ReorderableSongItem({
  index,
  count,
  title,
  subtitle,
  artworkUri,
  durationSeconds,
  highlighted = false,
  iconColor,
  rippleColor,
  background,
  dragFrom,
  dragTo,
  dragY,
  dragPitch,
  onDragStart,
  onDragEnd,
  onPress,
  onLongPress,
  onLayout,
}: ReorderableSongItemProps) {
  const onDragStartRef = useRef(onDragStart);
  onDragStartRef.current = onDragStart;
  const onDragEndRef = useRef(onDragEnd);
  onDragEndRef.current = onDragEnd;

  const startDrag = (from: number) => onDragStartRef.current(from);
  const finishDrag = (from: number, to: number) =>
    onDragEndRef.current(from, to);

  const pan = usePanGesture({
    activateAfterLongPress: DRAG_DELAY_MS,
    onActivate: () => {
      dragFrom.value = index;
      dragTo.value = index;
      dragY.value = 0;
      scheduleOnRN(startDrag, index);
    },
    onUpdate: event => {
      if (dragFrom.value !== index) return;
      dragY.value = event.translationY;
      const offset = Math.round(event.translationY / dragPitch.value);
      dragTo.value = Math.max(0, Math.min(count - 1, index + offset));
    },
    onDeactivate: event => {
      if (dragFrom.value !== index) return;
      const to = event.canceled ? index : dragTo.value;
      dragFrom.value = -1;
      dragTo.value = -1;
      dragY.value = 0;
      scheduleOnRN(finishDrag, index, to);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const from = dragFrom.value;
    if (from === -1) {
      return {
        backgroundColor: 'transparent',
        transform: [{ translateY: 0 }],
        zIndex: 0,
        elevation: 0,
      };
    }
    const to = dragTo.value;
    let translateY = 0;
    if (index === from) {
      translateY = dragY.value;
    } else if (from < to && index > from && index <= to) {
      translateY = -dragPitch.value;
    } else if (from > to && index >= to && index < from) {
      translateY = dragPitch.value;
    }
    return {
      // Only the lifted row is opaque: on a resting row, the fill would cover
      // the shadow of the highlighted row above it.
      backgroundColor: index === from ? background : 'transparent',
      transform: [{ translateY }],
      zIndex: index === from ? 2 : 1,
      elevation: index === from ? 6 : 0,
    };
  });

  const handle = (
    <GestureDetector gesture={pan}>
      <View className="ml-1 h-12 w-9 items-center justify-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reorder ${title}`}
          accessibilityHint="Hold and drag to reorder"
          accessibilityActions={[
            { name: 'decrement', label: 'Move up' },
            { name: 'increment', label: 'Move down' },
          ]}
          onAccessibilityAction={event => {
            if (event.nativeEvent.actionName === 'decrement' && index > 0) {
              finishDrag(index, index - 1);
            } else if (
              event.nativeEvent.actionName === 'increment' &&
              index < count - 1
            ) {
              finishDrag(index, index + 1);
            }
          }}
          onPress={() => {}}
          hitSlop={8}
          className="h-10 w-9 items-center justify-center"
        >
          <SymbolView name={DRAG_ICON} size={20} tintColor={iconColor} />
        </Pressable>
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View style={animatedStyle}>
      <SongRow
        title={title}
        subtitle={subtitle}
        artworkUri={artworkUri}
        durationSeconds={durationSeconds}
        highlighted={highlighted}
        iconColor={iconColor}
        rippleColor={rippleColor}
        dragHandle={handle}
        onPress={onPress}
        onLongPress={onLongPress}
        onLayout={onLayout}
      />
    </Animated.View>
  );
}
