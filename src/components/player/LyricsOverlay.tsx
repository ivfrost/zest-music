import { useAudioProgress } from '@/hooks/useAudio';
import type { ParsedLyrics } from '@/lib/lyrics/parse';
import { currentLineIndex } from '@/lib/lyrics/position';
import { Image } from 'expo-image';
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
  useReducedMotion,
} from 'react-native-reanimated';

/**
 * Fixed colors, not theme colors: the text must read on any cover. On a white
 * cover the scrim leaves #4d4d4d, which gives white 8.4:1 and dimmed 5.6:1.
 */
const SCRIM = 'rgba(0, 0, 0, 0.7)';
const BUTTON_BACKING = 'rgba(0, 0, 0, 0.65)';
const BRIGHT = '#ffffff';
const PRESSED = 'rgba(255, 255, 255, 0.24)';
const DIMMED = 'rgba(255, 255, 255, 0.75)';
const SOLID = '#1c1c1e';

const BUTTON_SIZE = 48;
const BUTTON_INSET = 8;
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
  lyrics: ParsedLyrics;
  open: boolean;
  onToggle: () => void;
  artworkUri: string | null;
  size: number;
  onSeek: (seconds: number) => void;
  /** The sideways swipe that changes song. */
  swipeGesture: ReturnType<typeof usePanGesture>;
  /** Moves the lyrics with the artwork during that swipe. */
  slideStyle: AnimatedStyle<ViewStyle>;
  /** True while a finger is on the lyrics, so the player does not drag. */
  onTouchingChange: (touching: boolean) => void;
};

/** Lyrics over the artwork square, and the button that shows and hides them. */
export function LyricsOverlay({
  trackKey,
  lyrics,
  open,
  onToggle,
  artworkUri,
  size,
  onSeek,
  swipeGesture,
  slideStyle,
  onTouchingChange,
}: LyricsOverlayProps) {
  return (
    <>
      {open ? (
        // The frame stays put and clips the panel as it slides.
        <View
          className="absolute left-0 top-0 overflow-hidden rounded-md3-lg"
          style={{ width: size, height: size }}
          pointerEvents="box-none"
        >
          <GestureDetector gesture={swipeGesture}>
            <Animated.View
              style={[
                { width: size, height: size, backgroundColor: SOLID },
                slideStyle,
              ]}
              onTouchStart={() => onTouchingChange(true)}
              onTouchEnd={() => onTouchingChange(false)}
              onTouchCancel={() => onTouchingChange(false)}
            >
              {artworkUri ? (
                <Image
                  source={{ uri: artworkUri }}
                  style={{ position: 'absolute', width: size, height: size }}
                  contentFit="cover"
                  blurRadius={24}
                  cachePolicy="memory-disk"
                  accessible={false}
                />
              ) : null}
              <View
                className="absolute inset-0"
                style={{ backgroundColor: SCRIM }}
              />
              {/* A new song starts from its top and follows again. */}
              <LyricLines key={trackKey} lyrics={lyrics} onSeek={onSeek} />
            </Animated.View>
          </GestureDetector>
        </View>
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
  onSeek,
}: {
  lyrics: ParsedLyrics;
  onSeek: (seconds: number) => void;
}) {
  const { positionSeconds } = useAudioProgress();
  const current = lyrics.synced
    ? currentLineIndex(lyrics.lines, positionSeconds)
    : -1;
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportHeight = useRef(0);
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

  return (
    <>
      <ScrollView
        ref={scrollRef}
        // The frame stops above the button, so no line can pass under it.
        style={{ marginBottom: BUTTON_SIZE + BUTTON_INSET * 2 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 32 }}
        showsVerticalScrollIndicator={false}
        fadingEdgeLength={48}
        nestedScrollEnabled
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
              accessibilityHint={time === null ? undefined : 'Plays from here'}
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
              <Text
                className={
                  isCurrent
                    ? 'text-center text-title-large font-semibold'
                    : 'text-center text-body-large'
                }
                style={{ color: isCurrent || !lyrics.synced ? BRIGHT : DIMMED }}
              >
                {line.text}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {lyrics.synced && !isFollowing ? (
        // Beside the close button, in the space no line passes under.
        <View
          className="overflow-hidden"
          style={{
            position: 'absolute',
            left: BUTTON_INSET,
            bottom: BUTTON_INSET,
            borderRadius: BUTTON_SIZE / 2,
            backgroundColor: BUTTON_BACKING,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Scrolls with the song again"
            onPress={() => setIsFollowing(true)}
            android_ripple={{ color: PRESSED }}
            className="justify-center px-4"
            style={{ height: BUTTON_SIZE }}
          >
            <Text
              className="text-body-medium font-medium"
              style={{ color: BRIGHT }}
            >
              Follow song
            </Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}
