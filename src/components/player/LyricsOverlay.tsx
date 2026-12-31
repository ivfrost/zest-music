import { useAudioProgress } from '@/hooks/useAudio';
import { FADE_IN_MS, FADE_OUT_MS } from '@/hooks/useFadeSwap';
import type { ParsedLyrics } from '@/lib/lyrics/parse';
import { currentLineIndex } from '@/lib/lyrics/position';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import {
  GestureDetector,
  type usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  type AnimatedStyle,
  FadeIn,
  LayoutAnimationConfig,
  FadeOut,
  cubicBezier,
  useReducedMotion,
} from 'react-native-reanimated';

import {
  BRIGHT,
  BUTTON_BACKING,
  BUTTON_INSET,
  BUTTON_SIZE,
  PRESSED,
} from './overlayButtons';

/**
 * Fixed colors, not theme colors: the text must read on any cover. On a white
 * cover the scrim leaves #595959, which gives white 7:1 and dimmed 5.2:1.
 */
const SCRIM = 'rgba(0, 0, 0, 0.65)';

const PANEL_IN = FadeIn.duration(220);
const PANEL_OUT = FadeOut.duration(160);
// The same fade as a translation: the old lines leave, then the new ones arrive.
const LINES_IN = FadeIn.duration(FADE_IN_MS).delay(FADE_OUT_MS);
const LINES_OUT = FadeOut.duration(FADE_OUT_MS);
/** Outgoing and incoming lyrics share the panel. */
const FILL = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as const;

const DIMMED_OPACITY = 0.8;
/** The current line grows by scaling, so its text never wraps anew. */
const CURRENT_SCALE = 22 / 16;
/** Leaves a scaled line room to stay inside the panel. */
const LINE_WIDTH = `${Math.floor(100 / CURRENT_SCALE)}%` as const;
const LINE_GROW_MS = 250;
const LINE_EASING = cubicBezier(0.23, 1, 0.32, 1);

/** Height of a one-line lyric: its text and padding. */
const LINE_HEIGHT = 40;
/** Auto-scroll stays off this long after the listener scrolls. */

/** What the player around the artwork needs to know about the lyrics. */
export type LyricsGuard = {
  /** A finger is on the lyrics, so the player must not drag. */
  touching: boolean;
  /** Set while lyrics are on screen, for the Back button. */
  close: (() => void) | null;
};

type LyricsOverlayProps = {
  trackKey: string | null;
  /** Undefined while the song's lyrics load. */
  lyrics: ParsedLyrics | undefined;
  /** Fades the lines when they switch between original and translation. */
  linesStyle?: AnimatedStyle<ViewStyle>;
  open: boolean;
  onToggle: () => void;
  size: number;
  onSeek: (seconds: number) => void;
  /** The sideways swipe that changes song. */
  swipeGesture: ReturnType<typeof usePanGesture>;
  /** True while a finger is on the lyric lines, so the player does not drag. */
  onTouchingChange: (touching: boolean) => void;
};

/** Lyrics over the artwork square, and the button that shows and hides them. */
export function LyricsOverlay({
  trackKey,
  lyrics,
  linesStyle,
  open,
  onToggle,
  size,
  onSeek,
  swipeGesture,
  onTouchingChange,
}: LyricsOverlayProps) {
  return (
    <>
      {open ? (
        // The panel stays put; the blurred covers slide underneath it.
        <Animated.View
          entering={PANEL_IN}
          exiting={PANEL_OUT}
          className="absolute left-0 top-0 overflow-hidden rounded-md3-lg"
          style={{ width: size, height: size }}
          pointerEvents="box-none"
        >
          <GestureDetector gesture={swipeGesture}>
            <View style={{ width: size, height: size, backgroundColor: SCRIM }}>
              {/* Opening the panel is fade enough for its first lines. */}
              <LayoutAnimationConfig skipEntering>
                {/* A new song starts from its top and follows again. */}
                {lyrics ? (
                  <Animated.View
                    key={trackKey}
                    entering={LINES_IN}
                    exiting={LINES_OUT}
                    style={FILL}
                  >
                    <LyricLines
                      lyrics={lyrics}
                      linesStyle={linesStyle}
                      size={size}
                      onSeek={onSeek}
                      onTouchingChange={onTouchingChange}
                    />
                  </Animated.View>
                ) : null}
              </LayoutAnimationConfig>
            </View>
          </GestureDetector>
        </Animated.View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Hide lyrics' : 'Show lyrics'}
        onPress={() => {
          onTouchingChange(false);
          onToggle();
        }}
        // The same circular ripple as IconButton. Plain styles only: class
        // names beside them lose the position.
        android_ripple={{
          color: PRESSED,
          borderless: true,
          foreground: true,
          radius: BUTTON_SIZE / 2,
        }}
        style={{
          position: 'absolute',
          right: BUTTON_INSET,
          bottom: BUTTON_INSET,
          width: BUTTON_SIZE,
          height: BUTTON_SIZE,
        }}
      >
        <View
          style={{
            flex: 1,
            borderRadius: BUTTON_SIZE / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: BUTTON_BACKING,
          }}
        >
          <SymbolView
            name={
              open
                ? { ios: 'xmark', android: 'close', web: 'close' }
                : { ios: 'quote.bubble', android: 'lyrics', web: 'lyrics' }
            }
            size={24}
            tintColor={BRIGHT}
          />
        </View>
      </Pressable>
    </>
  );
}

/** Mounted only while open, so a closed overlay follows no playback position. */
function LyricLines({
  lyrics,
  linesStyle,
  size,
  onSeek,
  onTouchingChange,
}: {
  lyrics: ParsedLyrics;
  linesStyle?: AnimatedStyle<ViewStyle>;
  size: number;
  onSeek: (seconds: number) => void;
  onTouchingChange: (touching: boolean) => void;
}) {
  const { positionSeconds } = useAudioProgress();
  const current = lyrics.synced
    ? currentLineIndex(lyrics.lines, positionSeconds)
    : -1;
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportHeight = useRef(0);
  // Room for the first and last lines to reach the middle.
  const edgeSpace = lyrics.synced
    ? Math.max(32, (size - BUTTON_SIZE - BUTTON_INSET * 2 - LINE_HEIGHT) / 2)
    : 32;
  const lineLayouts = useRef(new Map<number, { y: number; height: number }>());
  // Scrolling by hand leaves the reader there until they ask to follow again.
  const [isFollowing, setIsFollowing] = useState(true);

  const follow = useCallback(() => {
    if (!isFollowing || current < 0) return;
    const line = lineLayouts.current.get(current);
    if (!line) return;
    scrollRef.current?.scrollTo({
      y: Math.max(0, line.y - (viewportHeight.current - line.height) / 2),
      animated: !reducedMotion,
    });
  }, [current, isFollowing, reducedMotion]);
  useEffect(follow, [follow]);
  // Lines that go away under a finger never report it lifting.
  useEffect(() => () => onTouchingChange(false), []);

  return (
    <>
      <Animated.View style={[{ flex: 1 }, linesStyle]}>
        <ScrollView
          ref={scrollRef}
          // The frame stops above the button, so no line can pass under it.
          // The strip below it drags the player, like the bare artwork.
          style={{ marginBottom: BUTTON_SIZE + BUTTON_INSET * 2 }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingVertical: edgeSpace,
          }}
          // The first scroll can run before the content has its full height.
          onContentSizeChange={follow}
          showsVerticalScrollIndicator={false}
          fadingEdgeLength={48}
          nestedScrollEnabled
          onTouchStart={() => onTouchingChange(true)}
          onTouchEnd={() => onTouchingChange(false)}
          onTouchCancel={() => onTouchingChange(false)}
          onLayout={event => {
            viewportHeight.current = event.nativeEvent.layout.height;
            follow();
          }}
          onScrollBeginDrag={() => setIsFollowing(false)}
        >
          {lyrics.lines.map((line, index) => {
            const isCurrent = index === current;
            const time = line.timeSeconds;
            return (
              <Pressable
                // Lines repeat and the list never reorders.
                key={`${index}-${time}`}
                disabled={time === null}
                accessibilityRole={time === null ? 'text' : 'button'}
                accessibilityHint={
                  time === null ? undefined : 'Plays from here'
                }
                accessibilityState={{ selected: isCurrent }}
                onPress={() => {
                  if (time === null) return;
                  setIsFollowing(true);
                  onSeek(time);
                }}
                onLayout={event => {
                  const { y, height } = event.nativeEvent.layout;
                  lineLayouts.current.set(index, { y, height });
                  if (isCurrent) follow();
                }}
                className="py-2"
              >
                <Animated.View
                  style={{
                    alignSelf: 'center',
                    width: LINE_WIDTH,
                    opacity: isCurrent || !lyrics.synced ? 1 : DIMMED_OPACITY,
                    transform: [{ scale: isCurrent ? CURRENT_SCALE : 1 }],
                    transitionProperty: ['transform', 'opacity'],
                    transitionDuration: reducedMotion ? 0 : LINE_GROW_MS,
                    transitionTimingFunction: LINE_EASING,
                  }}
                >
                  <Text
                    className="text-center text-body-large font-semibold"
                    style={{ color: BRIGHT }}
                  >
                    {line.text}
                  </Text>
                </Animated.View>
              </Pressable>
            );
          })}
        </ScrollView>
      </Animated.View>
      {lyrics.synced && !isFollowing ? (
        // Centered in the button row, in the space no line passes under.
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: BUTTON_INSET,
            alignItems: 'center',
          }}
        >
          <View
            className="overflow-hidden"
            style={{
              borderRadius: BUTTON_SIZE / 2,
              backgroundColor: BUTTON_BACKING,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Scrolls with the song again"
              onPress={() => setIsFollowing(true)}
              android_ripple={{ color: PRESSED }}
              // Plain styles only: class names beside them are lost.
              style={{
                height: BUTTON_SIZE,
                paddingHorizontal: 16,
                justifyContent: 'center',
              }}
            >
              <Text
                className="text-body-medium font-medium"
                style={{ color: BRIGHT }}
              >
                Follow song
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </>
  );
}
