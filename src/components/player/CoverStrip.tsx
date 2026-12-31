import { ICON_SIZES } from '@/hooks/materialPalette';
import type { useMaterialTheme } from '@/hooks/useMaterialTheme';
import {
  type SwipeCells,
  claimLoadRequest,
  clampSlot,
  followPlayer,
  queueIndexForSlot,
  swipeStep,
  takeLoadSlot,
} from '@/lib/coverStrip';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import {
  type ReactNode,
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  type SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

type MaterialColors = ReturnType<typeof useMaterialTheme>['colors'];

/** Covers mounted around the one the finger has reached. */
const BEHIND = 4;
const AHEAD = 8;
const SLIDE = { duration: 250, easing: Easing.out(Easing.cubic) };
/** The covers soften behind the lyrics. The radius itself is never animated. */
const BLUR_RADIUS = 20;
const BLUR_IN = FadeIn.duration(220);
const BLUR_OUT = FadeOut.duration(160);

export type CoverQueue = {
  /** Changes identity whenever the queue does. */
  uris: readonly string[];
  index: number;
  /** A repeating queue can be swiped past its end. */
  wraps: boolean;
  coverAt: (index: number) => string | null;
};

const CoverLayer = memo(function CoverLayer({
  uri,
  size,
  colors,
  slot,
  position,
  blurred,
}: {
  uri: string | null;
  size: number;
  colors: MaterialColors;
  slot: number;
  position: SharedValue<number>;
  blurred: boolean;
}) {
  // A cover that mounts while the lyrics are up starts blurred, without a fade.
  const fades = useRef(false);
  useEffect(() => {
    fades.current = true;
  }, []);
  const layerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (slot - position.value) * size }],
  }));
  return (
    <Animated.View
      style={[{ position: 'absolute', top: 0, left: 0 }, layerStyle]}
    >
      <View
        className="items-center justify-center bg-surface-container-high"
        style={{ width: size, height: size }}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : blurred ? null : (
          <SymbolView
            name={{
              ios: 'music.note',
              android: 'music_note',
              web: 'music_note',
            }}
            size={ICON_SIZES.display}
            tintColor={colors.onSurfaceVariant}
          />
        )}
        {uri && blurred ? (
          <Animated.View
            entering={fades.current ? BLUR_IN : undefined}
            exiting={BLUR_OUT}
            style={{ position: 'absolute', width: size, height: size }}
          >
            <Image
              source={{ uri }}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
              blurRadius={BLUR_RADIUS}
              cachePolicy="memory-disk"
              accessible={false}
            />
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
});

/**
 * The swipeable artwork. Swipes move the strip on the UI thread alone.
 * `onSettle` runs only once the cover has landed and the finger is up, so
 * nothing loads and nothing else redraws while the user is still skipping.
 */
export function CoverStrip({
  queue,
  artworkUri,
  size,
  colors,
  onSettle,
  blurred,
  children,
}: {
  queue: CoverQueue;
  /** Artwork of the playing track, which may no longer be in the library. */
  artworkUri: string | null;
  size: number;
  colors: MaterialColors;
  /** `slot` is -1 to restart, or past the end when the queue repeats. */
  onSettle: (slot: number) => void;
  /** Blurs the covers, which keep sliding under the overlay. */
  blurred: boolean;
  /** Drawn over the artwork. It stays in place while the covers slide. */
  children?: (overlay: {
    gesture: ReturnType<typeof usePanGesture>;
  }) => ReactNode;
}) {
  const { uris, index, wraps, coverAt } = queue;
  const count = uris.length;
  const reducedMotion = useReducedMotion();
  /** Where the strip is drawn, in queue positions. */
  const position = useSharedValue(index);
  /** Where the latest swipe is heading. */
  const target = useSharedValue(index);
  const settled = useSharedValue(index);
  const requested = useSharedValue(false);
  /** A request to mount covers around the target is already on its way. */
  const mounting = useSharedValue(false);
  const touching = useSharedValue(false);
  const sliding = useSharedValue(false);
  const dragStart = useSharedValue(0);
  const touchStartX = useSharedValue(0);
  const [center, setCenter] = useState(index);
  /** The queue index the player should report next without a jump. */
  const expectedIndex = useRef(index);
  const cells: SwipeCells = {
    touching,
    sliding,
    target,
    settled,
    requested,
  };

  const jumpTo = (slot: number) => {
    cancelAnimation(position);
    position.set(slot);
    followPlayer(cells, slot);
    setCenter(slot);
  };

  // A button, the notification or the end of a track moved the queue.
  useLayoutEffect(() => {
    // The swiped-to track is now the one showing.
    if (index === expectedIndex.current) return;
    expectedIndex.current = index;
    jumpTo(index);
  }, [index]);

  const load = () => {
    const slot = takeLoadSlot(cells);
    if (slot === null) return;
    const next = queueIndexForSlot(slot, count, wraps);
    if (next === null) return;
    expectedIndex.current = next;
    onSettle(slot);
    // The restart and wrapped slots show the same art as the real position.
    if (next !== slot) jumpTo(next);
  };

  const loadWhenResting = () => {
    'worklet';
    if (claimLoadRequest(cells)) scheduleOnRN(load);
  };

  const mountAroundTarget = () => {
    mounting.set(false);
    setCenter(target.get());
  };

  const slideTo = (slot: number) => {
    'worklet';
    if (reducedMotion) {
      position.set(slot);
      return;
    }
    sliding.set(true);
    position.set(
      withTiming(slot, SLIDE, finished => {
        if (!finished) return;
        sliding.set(false);
        loadWhenResting();
      }),
    );
  };

  /** Starts after `activeX` across, unless it first moves `failY` down. */
  const usePanToSkip = (activeX: number, failY: number) =>
    usePanGesture({
      activeOffsetX: [-activeX, activeX],
      failOffsetY: [-failY, failY],
      onBegin: event => {
        touching.set(true);
        touchStartX.set(event.absoluteX);
      },
      onActivate: () => {
        cancelAnimation(position);
        sliding.set(false);
        dragStart.set(position.get());
      },
      onUpdate: event => {
        const next = dragStart.get() - event.translationX / Math.max(size, 1);
        const from = target.get();
        position.set(
          Math.max(
            clampSlot(from - 1, count, wraps),
            Math.min(clampSlot(from + 1, count, wraps), next),
          ),
        );
      },
      onDeactivate: event => {
        if (!event.canceled) {
          // Measured from touch-down: a quick swipe can arrive in one batch,
          // and `translationX` starts at activation.
          const step = swipeStep(
            event.absoluteX - touchStartX.get(),
            event.velocityX,
            size,
          );
          if (step !== 0) {
            target.set(clampSlot(target.get() + step, count, wraps));
            if (!mounting.get()) {
              mounting.set(true);
              scheduleOnRN(mountAroundTarget);
            }
          }
        }
        slideTo(target.get());
      },
      onFinalize: () => {
        touching.set(false);
        loadWhenResting();
      },
    });
  const gesture = usePanToSkip(8, 30);
  // Lyrics scroll up and down, so only a clearly sideways drag changes song.
  const overlayGesture = usePanToSkip(24, 12);
  // With no queue there is still the playing track to show.
  const slots: number[] = count === 0 ? [index] : [];
  for (let slot = center - BEHIND; slot <= center + AHEAD; slot += 1) {
    if (slot >= -1 && queueIndexForSlot(slot, count, wraps) !== null) {
      slots.push(slot);
    }
  }

  return (
    // The overlay is a sibling of the gesture, so touching it never swipes
    // the cover underneath.
    <View style={{ width: size, height: size }}>
      <GestureDetector gesture={gesture}>
        <View
          className="overflow-hidden rounded-md3-lg bg-surface-container-high"
          style={{ width: size, height: size }}
        >
          {slots.map(slot => {
            const at = queueIndexForSlot(slot, count, wraps) ?? index;
            return (
              <CoverLayer
                key={slot}
                uri={at === index ? artworkUri : coverAt(at)}
                size={size}
                colors={colors}
                slot={slot}
                position={position}
                blurred={blurred}
              />
            );
          })}
        </View>
      </GestureDetector>
      {children?.({ gesture: overlayGesture })}
    </View>
  );
}
