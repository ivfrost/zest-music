import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import {
  type ComponentRef,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  FlatList,
  PanResponder,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { FilterDropdown } from '@/components/FilterDropdown';
import { IconButton } from '@/components/IconButton';
import { MarqueeText } from '@/components/MarqueeText';
import { PlayButton } from '@/components/PlayButton';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { useAudioProgress } from '@/hooks/useAudio';
import { usePreferences } from '@/hooks/usePreferences';
import { useTrackLyrics } from '@/hooks/useTrackLyrics';
import { type LyricsGuard, LyricsOverlay } from './LyricsOverlay';
import type { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { openExternalSearch } from '@/lib/externalSearch';
import {
  LIBRARY_LIST_PROPS,
  LIST_PRESS_DELAY_MS,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { FILLED_SYMBOL_WEIGHT } from '@/lib/symbolWeights';
import { radius, spacing } from '@/theme';
import { pressSpring } from '@/theme/motion';
import type { RepeatMode } from '@/types/playback';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

type MaterialColors = ReturnType<typeof useMaterialTheme>['colors'];

const QUEUE_HANDLE_HEIGHT = 68;
const PLAYER_HEADER_HEIGHT = 48 + spacing.sm * 2;
// Fallback row height: 40dp artwork + py-2. A real row replaces it.
const QUEUE_ROW_HEIGHT = 54;
const QUEUE_PEEK_ROWS = 4;
type QueueLevel = 'closed' | 'peek' | 'mid' | 'full';

// Fine seek shows this many seconds across the bar, with a tick every 5 seconds.
const FINE_WINDOW_SECONDS = 60;
const FINE_TICK_SECONDS = 5;

/**
 * Marks a ListenBrainz pick. No fixed height, so it grows with the font; the
 * row's accessibility label already says what it means.
 */
function PickChip({ colors }: { colors: MaterialColors }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View className="shrink-0 flex-row items-center gap-1 rounded-md3-sm bg-primary-container px-1.5">
      <SymbolView
        name={{
          ios: 'sparkles',
          android: 'auto_awesome',
          web: 'auto_awesome',
        }}
        // The glyph follows the font size setting by itself; its box does not.
        size={12}
        style={{ width: 12 * fontScale, height: 12 * fontScale }}
        tintColor={colors.onPrimaryContainer}
      />
      {/* Android's extra font padding would push the word off center. */}
      <Text
        className="text-label-small leading-4 font-medium text-on-primary-container"
        style={{ includeFontPadding: false, textAlignVertical: 'center' }}
      >
        Pick
      </Text>
    </View>
  );
}

type QueueTrack = {
  queueIndex: number;
  uri: string;
  title: string;
  artist: string;
  artworkUri: string | null;
  durationSeconds: number | null;
  recommended?: boolean;
  /** Part of the replaced queue: shown, not playable. */
  paused?: boolean;
};

type PlayerArtist = { id: string; name: string };

type FullPlayerProps = {
  isExpanded: boolean;
  title: string;
  artist: string;
  artistLinks: readonly PlayerArtist[];
  /** `id` is null when the playing file is no longer in the library. */
  album: { id: string | null; title: string } | null;
  artworkUri: string | null;
  previousCover: { artworkUri: string | null; trackKey: string } | null;
  nextCover: { artworkUri: string | null; trackKey: string } | null;
  queueLabel: string;
  trackKey: string | null;
  artworkSize: number;
  isPlaying: boolean;
  isLoading: boolean;
  progressFrozen?: boolean;
  onCoverSwipeCommit?: () => void;
  isShuffling: boolean;
  repeatMode: RepeatMode;
  durationSeconds: number;
  onShuffle: () => void;
  onLoop: () => void;
  onPrevious: () => void | Promise<void>;
  onSwipePrevious?: () => void | Promise<void>;
  onToggle: () => void;
  onNext: () => void | Promise<void>;
  onSeek: (seconds: number) => void;
  lyricsGuard: RefObject<LyricsGuard>;
  onCollapse: () => void;
  onAddToPlaylist?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onPlaySimilar?: () => void;
  isSimilarQueue: boolean;
  onStopSimilar: () => void;
  /** Briefly replaces the header label. */
  notice?: string;
  onOpenArtist: (artistId: string) => void;
  onOpenAlbum: (releaseId: string) => void;
  queueTracks: QueueTrack[];
  pausedTracks: QueueTrack[];
  onSelectQueueTrack: (index: number) => void;
  colors: MaterialColors;
  rippleColor: string;
};

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const paddedSeconds = String(remainingSeconds).padStart(2, '0');

  return hours > 0
    ? `${hours}:${String(remainingMinutes).padStart(2, '0')}:${paddedSeconds}`
    : `${minutes}:${paddedSeconds}`;
}

function SeekBar({
  positionSeconds,
  durationSeconds,
  onSeek,
  colors,
}: {
  positionSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
  colors: MaterialColors;
}) {
  const [draftFraction, setDraftFraction] = useState<number | null>(null);
  const widthRef = useRef(0);
  const durationRef = useRef(durationSeconds);
  const onSeekRef = useRef(onSeek);
  const startFraction = useRef(0);
  const latestFraction = useRef(0);
  const fineStartFraction = useRef(0);
  const fineCenterSeconds = useRef(0);
  const fineScrubbingRef = useRef(false);
  const [fineScrubbing, setFineScrubbing] = useState(false);
  const pendingSeekFraction = useRef<number | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSeekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progress =
    durationSeconds > 0
      ? Math.min(1, Math.max(0, positionSeconds / durationSeconds))
      : 0;
  const displayedFraction = draftFraction ?? progress;
  // Position ticks arrive about four times a second. Animate between them on
  // the UI thread so the bar creeps continuously instead of jumping, and use
  // the same value for scrubbing so the thumb tracks the finger live.
  const reducedMotion = useReducedMotion();
  const animatedFraction = useSharedValue(displayedFraction);
  const lastTickAt = useRef(0);
  useEffect(() => {
    if (draftFraction !== null) {
      animatedFraction.value = draftFraction;
      lastTickAt.current = 0;
      return;
    }
    const now = Date.now();
    const elapsed = lastTickAt.current ? now - lastTickAt.current : 500;
    lastTickAt.current = now;

    if (reducedMotion || progress < animatedFraction.value) {
      // Reduced motion, a new track, or a backwards seek: snap immediately.
      animatedFraction.value = progress;
      return;
    }

    animatedFraction.value = withTiming(progress, {
      duration: Math.min(1000, Math.max(250, elapsed)),
      easing: Easing.linear,
    });
  }, [animatedFraction, draftFraction, progress, reducedMotion]);
  const fineSpanSeconds = Math.min(FINE_WINDOW_SECONDS, durationSeconds);
  const fineSpanRef = useRef(fineSpanSeconds);
  fineSpanRef.current = fineSpanSeconds;
  // Centered on the reference second at any position, so ticks can fall outside.
  const fineWindowStart = fineCenterSeconds.current - fineSpanSeconds / 2;
  const fineWindowRef = useRef({ start: 0, end: 0 });
  fineWindowRef.current = {
    start: fineWindowStart,
    end: fineWindowStart + fineSpanSeconds,
  };
  const fineMarker =
    fineSpanSeconds > 0
      ? (displayedFraction * durationSeconds - fineWindowStart) /
        fineSpanSeconds
      : 0;
  // Ticks are offsets from the reference second, so they stay symmetric.
  const fineTicks: { offset: number; label: string }[] = [];
  const fineSecondTicks: number[] = [];
  if (fineScrubbing && fineSpanSeconds > 0) {
    const half = Math.floor(fineSpanSeconds / 2);
    for (let delta = -half; delta <= half; delta += 1) {
      if (delta === 0) continue;
      const time = fineCenterSeconds.current + delta;
      if (time < 0 || time > durationSeconds) continue;
      if (delta % FINE_TICK_SECONDS !== 0) {
        fineSecondTicks.push(0.5 + delta / fineSpanSeconds);
        continue;
      }
      // The edge ticks have no room for a label.
      if (Math.abs(delta) >= fineSpanSeconds / 2) continue;
      fineTicks.push({
        offset: 0.5 + delta / fineSpanSeconds,
        label: `${delta > 0 ? '+' : ''}${delta}`,
      });
    }
  }
  const lastTickRef = useRef<number | null>(null);

  durationRef.current = durationSeconds;
  onSeekRef.current = onSeek;

  const clearHoldTimer = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(() => {
    if (pendingSeekFraction.current === null) return;

    if (durationSeconds <= 0) {
      pendingSeekFraction.current = null;
      setDraftFraction(null);
      return;
    }

    const targetSeconds = pendingSeekFraction.current * durationSeconds;
    if (Math.abs(positionSeconds - targetSeconds) <= 0.75) {
      pendingSeekFraction.current = null;
      if (pendingSeekTimer.current) clearTimeout(pendingSeekTimer.current);
      pendingSeekTimer.current = null;
      setDraftFraction(null);
    }
  }, [durationSeconds, positionSeconds]);

  useEffect(
    () => () => {
      clearHoldTimer();
      if (pendingSeekTimer.current) clearTimeout(pendingSeekTimer.current);
    },
    [],
  );

  const clampFraction = (fraction: number) =>
    Math.min(1, Math.max(0, fraction));
  const scheduleFineScrub = () => {
    if (fineScrubbingRef.current) return;
    clearHoldTimer();
    holdTimer.current = setTimeout(() => {
      const seconds = Math.round(latestFraction.current * durationRef.current);
      const fraction = seconds / Math.max(1, durationRef.current);
      fineCenterSeconds.current = seconds;
      fineStartFraction.current = fraction;
      latestFraction.current = fraction;
      fineScrubbingRef.current = true;
      setFineScrubbing(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setDraftFraction(fraction);
    }, 300);
  };

  const tickFor = (fraction: number) =>
    Math.round(
      (fraction * durationRef.current) / (fineScrubbingRef.current ? 1 : 5),
    );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => durationRef.current > 0,
        onMoveShouldSetPanResponderCapture: () => durationRef.current > 0,
        onStartShouldSetPanResponder: () => durationRef.current > 0,
        onMoveShouldSetPanResponder: () => durationRef.current > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: event => {
          pendingSeekFraction.current = null;
          if (pendingSeekTimer.current) clearTimeout(pendingSeekTimer.current);
          pendingSeekTimer.current = null;
          const fraction = clampFraction(
            event.nativeEvent.locationX / Math.max(1, widthRef.current),
          );
          startFraction.current = fraction;
          latestFraction.current = fraction;
          lastTickRef.current = tickFor(fraction);
          fineScrubbingRef.current = false;
          setFineScrubbing(false);
          setDraftFraction(fraction);
          scheduleFineScrub();
        },
        onPanResponderMove: (_event, gesture) => {
          const rawFraction = clampFraction(
            fineScrubbingRef.current
              ? fineStartFraction.current +
                  (gesture.dx / Math.max(1, widthRef.current)) *
                    (fineSpanRef.current / Math.max(1, durationRef.current))
              : startFraction.current +
                  gesture.dx / Math.max(1, widthRef.current),
          );
          let fraction = rawFraction;
          if (fineScrubbingRef.current) {
            const start = Math.max(0, fineWindowRef.current.start);
            const end = Math.min(
              durationRef.current,
              fineWindowRef.current.end,
            );
            fraction =
              Math.min(
                end,
                Math.max(start, Math.round(rawFraction * durationRef.current)),
              ) / Math.max(1, durationRef.current);
          }
          latestFraction.current = fraction;
          const tick = tickFor(fraction);
          if (fineScrubbingRef.current && tick !== lastTickRef.current) {
            lastTickRef.current = tick;
            Haptics.selectionAsync();
          }
          setDraftFraction(fraction);
          if (!fineScrubbingRef.current && Math.abs(gesture.dx) > 3) {
            clearHoldTimer();
          }
        },
        onPanResponderRelease: _event => {
          clearHoldTimer();
          const fraction = fineScrubbingRef.current
            ? clampFraction(
                Math.round(latestFraction.current * durationRef.current) /
                  Math.max(1, durationRef.current),
              )
            : latestFraction.current;
          pendingSeekFraction.current = fraction;
          setDraftFraction(fraction);
          onSeekRef.current(fraction * durationRef.current);
          fineScrubbingRef.current = false;
          setFineScrubbing(false);
          if (pendingSeekTimer.current) clearTimeout(pendingSeekTimer.current);
          pendingSeekTimer.current = setTimeout(() => {
            pendingSeekFraction.current = null;
            pendingSeekTimer.current = null;
            setDraftFraction(null);
          }, 2500);
        },
        onPanResponderTerminate: () => {
          clearHoldTimer();
          fineScrubbingRef.current = false;
          setFineScrubbing(false);
          pendingSeekFraction.current = null;
          if (pendingSeekTimer.current) clearTimeout(pendingSeekTimer.current);
          pendingSeekTimer.current = null;
          setDraftFraction(null);
        },
      }),
    [],
  );

  const seekBy = (delta: number) => {
    onSeek(Math.min(durationSeconds, Math.max(0, positionSeconds + delta)));
  };

  const thumbScale = useSharedValue(1);
  const isScrubbing = draftFraction !== null;
  useEffect(() => {
    const target = isScrubbing ? 1.5 : 1;
    thumbScale.value = reducedMotion ? target : withSpring(target, pressSpring);
  }, [isScrubbing, reducedMotion, thumbScale]);
  const fillAnimatedStyle = useAnimatedStyle(() => ({
    width: `${animatedFraction.value * 100}%`,
  }));
  const thumbAnimatedStyle = useAnimatedStyle(() => ({
    left: `${animatedFraction.value * 100}%`,
    transform: [{ translateY: -8 }, { scale: thumbScale.value }],
  }));

  return (
    <View className="mx-4 mt-7" style={{ alignSelf: 'stretch' }}>
      <View
        {...panResponder.panHandlers}
        hitSlop={{ top: 18, bottom: 18, left: 8, right: 8 }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Playback position"
        accessibilityValue={{
          min: 0,
          max: Math.max(0, durationSeconds),
          now: Math.min(
            draftFraction === null
              ? positionSeconds
              : draftFraction * durationSeconds,
            durationSeconds,
          ),
          text: `${formatTime(
            draftFraction === null
              ? positionSeconds
              : draftFraction * durationSeconds,
          )} of ${formatTime(durationSeconds)}`,
        }}
        accessibilityActions={[
          { name: 'increment', label: 'Seek forward 10 seconds' },
          { name: 'decrement', label: 'Seek back 10 seconds' },
        ]}
        onAccessibilityAction={event => {
          if (event.nativeEvent.actionName === 'increment') seekBy(10);
          if (event.nativeEvent.actionName === 'decrement') seekBy(-10);
        }}
        onLayout={event => {
          widthRef.current = event.nativeEvent.layout.width;
        }}
        className="h-8 justify-end"
      >
        {/* Bar must be the touch target, or locationX is thumb-relative. */}
        <View
          pointerEvents="none"
          className="absolute left-0 right-0 h-1.5 overflow-hidden rounded-md3-full"
          style={{
            top: '50%',
            transform: [{ translateY: -3 }],
            backgroundColor: colors.surfaceContainerHighest,
          }}
        >
          <Animated.View
            className="h-full rounded-md3-full"
            style={[{ backgroundColor: colors.primary }, fillAnimatedStyle]}
          />
        </View>
        <Animated.View
          pointerEvents="none"
          className="absolute h-4 w-4 rounded-md3-full"
          style={[
            {
              top: '50%',
              marginLeft: -8,
              backgroundColor: colors.primary,
              opacity: durationSeconds > 0 ? 1 : 0,
            },
            thumbAnimatedStyle,
          ]}
        />
        {fineScrubbing ? (
          <View
            pointerEvents="none"
            className="absolute left-0 right-0 overflow-hidden rounded-md3-full"
            style={{
              top: -30,
              height: 22,
              backgroundColor: colors.surfaceContainerHigh,
            }}
          >
            {fineSecondTicks.map(offset => (
              <View
                key={offset}
                className="absolute"
                style={{
                  left: `${offset * 100}%`,
                  top: 3,
                  width: 1,
                  height: 3,
                  backgroundColor: colors.onSurfaceVariant,
                  opacity: 0.35,
                }}
              />
            ))}
            {fineTicks.map(tick => (
              <Fragment key={tick.label}>
                <View
                  className="absolute rounded-md3-full"
                  style={{
                    left: `${tick.offset * 100}%`,
                    top: 2,
                    width: 1,
                    height: 5,
                    backgroundColor: colors.onSurfaceVariant,
                  }}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    position: 'absolute',
                    left: `${tick.offset * 100}%`,
                    top: 8,
                    width: 26,
                    marginLeft: -13,
                    textAlign: 'center',
                    fontSize: 9,
                    color: colors.onSurfaceVariant,
                    opacity: 0.6,
                  }}
                >
                  {tick.label}
                </Text>
              </Fragment>
            ))}
            <View
              className="absolute rounded-md3-full"
              style={{
                left: `${fineMarker * 100}%`,
                top: 0,
                marginLeft: -2,
                width: 4,
                height: '100%',
                backgroundColor: colors.primary,
              }}
            />
          </View>
        ) : null}
      </View>
      <View className="flex-row justify-between">
        <Text className="text-label-medium text-on-surface-variant">
          {formatTime(
            draftFraction === null
              ? positionSeconds
              : displayedFraction * durationSeconds,
          )}
        </Text>
        <Text className="text-label-medium text-on-surface-variant">
          {formatTime(durationSeconds)}
        </Text>
      </View>
    </View>
  );
}

/**
 * Keeps the position tick inside the seek bar instead of re-rendering the whole
 * player (and its queue sheet) four times a second.
 */
function SeekBarWithProgress({
  durationSeconds,
  onSeek,
  colors,
  frozen = false,
}: Pick<FullPlayerProps, 'durationSeconds' | 'onSeek' | 'colors'> & {
  frozen?: boolean;
}) {
  const { positionSeconds } = useAudioProgress();
  const lastPositionRef = useRef(positionSeconds);
  if (!frozen) lastPositionRef.current = positionSeconds;
  const shownPosition = frozen ? lastPositionRef.current : positionSeconds;

  return (
    <SeekBar
      positionSeconds={shownPosition}
      durationSeconds={durationSeconds}
      onSeek={onSeek}
      colors={colors}
    />
  );
}

function CoverArtwork({
  uri,
  size,
  colors,
}: {
  uri: string | null;
  size: number;
  colors: MaterialColors;
}) {
  return (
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
      ) : (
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
    </View>
  );
}

function CoverLayer({
  uri,
  size,
  colors,
  slot,
  offset,
}: {
  uri: string | null;
  size: number;
  colors: MaterialColors;
  slot: number;
  offset: SharedValue<number>;
}) {
  const layerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value + slot * size }],
  }));
  return (
    <Animated.View
      style={[{ position: 'absolute', top: 0, left: 0 }, layerStyle]}
    >
      <CoverArtwork uri={uri} size={size} colors={colors} />
    </Animated.View>
  );
}

type CoverSwipe = {
  coverOffset: SharedValue<number>;
  coverGestureStart: SharedValue<number>;
  coverRestOffset: SharedValue<number>;
  coverWidth: SharedValue<number>;
  canSwipeNext: boolean;
  canSwipePrevious: boolean;
  reducedMotion: boolean;
  completeCoverSwipe: (isNext: boolean) => void;
};

/**
 * The sideways swipe that changes song. It starts after `activeX` points
 * across, unless the finger has moved `failY` points up or down first.
 */
function useCoverSwipe(
  {
    coverOffset,
    coverGestureStart,
    coverRestOffset,
    coverWidth,
    canSwipeNext,
    canSwipePrevious,
    reducedMotion,
    completeCoverSwipe,
  }: CoverSwipe,
  activeX: number,
  failY: number,
) {
  return usePanGesture({
    enabled: true,
    activeOffsetX: [-activeX, activeX],
    failOffsetY: [-failY, failY],
    onActivate: () => {
      cancelAnimation(coverOffset);
      coverGestureStart.set(coverOffset.get());
    },
    onUpdate: event => {
      const nextOffset = coverGestureStart.get() + event.translationX;
      const rest = coverRestOffset.get();
      const width = coverWidth.get();
      const minOffset = canSwipeNext ? rest - width : rest;
      const maxOffset = canSwipePrevious ? rest + width : rest;
      coverOffset.set(Math.max(minOffset, Math.min(maxOffset, nextOffset)));
    },
    onDeactivate: event => {
      if (event.canceled) {
        coverOffset.set(
          withSpring(coverRestOffset.get(), {
            duration: 300,
            dampingRatio: 0.8,
            velocity: event.velocityX,
            overshootClamping: true,
          }),
        );
        return;
      }

      const rest = coverRestOffset.get();
      const width = coverWidth.get();
      const threshold = Math.max(36, width * 0.14);
      const swipeLeft =
        canSwipeNext &&
        (event.translationX < -threshold ||
          (event.velocityX < -400 && event.translationX < -8));
      const swipeRight =
        canSwipePrevious &&
        (event.translationX > threshold ||
          (event.velocityX > 400 && event.translationX > 8));

      if (!swipeLeft && !swipeRight) {
        coverOffset.set(
          withSpring(rest, {
            duration: 300,
            dampingRatio: 0.8,
            velocity: event.velocityX,
            overshootClamping: true,
          }),
        );
        return;
      }

      // Start loading the neighboring track as soon as the swipe commits, so
      // playback can begin while the cover animation finishes.
      scheduleOnRN(completeCoverSwipe, swipeLeft);
      const destination = rest + (swipeLeft ? -1 : 1) * Math.max(width, 1);
      // Move the rest point now so another swipe can start before React
      // commits this track change.
      coverRestOffset.set(destination);
      if (reducedMotion) {
        coverOffset.set(destination);
        return;
      }

      coverOffset.set(
        withTiming(destination, {
          duration: 300,
          easing: Easing.out(Easing.cubic),
        }),
      );
    },
  });
}

export function FullPlayer({
  isExpanded,
  title,
  artist,
  artistLinks,
  album,
  artworkUri,
  previousCover,
  nextCover,
  queueLabel,
  trackKey,
  artworkSize,
  isPlaying,
  isLoading,
  progressFrozen = false,
  onCoverSwipeCommit,
  isShuffling,
  repeatMode,
  durationSeconds,
  onShuffle,
  onLoop,
  onPrevious,
  onSwipePrevious,
  onToggle,
  onNext,
  onSeek,
  lyricsGuard,
  onCollapse,
  onAddToPlaylist,
  isFavorite = false,
  onToggleFavorite,
  onPlaySimilar,
  isSimilarQueue,
  onStopSimilar,
  notice,
  onOpenArtist,
  onOpenAlbum,
  queueTracks,
  pausedTracks,
  onSelectQueueTrack,
  colors,
  rippleColor,
}: FullPlayerProps) {
  const youtubeQuery = [title, artist]
    .filter(value => value && value !== 'Unknown Artist')
    .join(' ');
  const playerActions = [
    ...(onAddToPlaylist
      ? [{ label: 'Add to playlist', onPress: onAddToPlaylist }]
      : []),
    ...(youtubeQuery
      ? [
          {
            label: 'Search on YouTube',
            onPress: () => void openExternalSearch(youtubeQuery),
          },
        ]
      : []),
  ];
  const [queueSheetLevel, setQueueSheetLevel] = useState<QueueLevel>('closed');
  const [isQueueDragging, setIsQueueDragging] = useState(false);
  // The list only mounts while the sheet is open, so a collapsed sheet can
  // never show a row even if a transform fails to apply.
  const isQueueOpen = queueSheetLevel !== 'closed' || isQueueDragging;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  // Sized from the window, not onLayout: the player container is 64px tall while
  // collapsed and gets re-measured throughout the expand animation.
  const queueSheetHeight = Math.max(
    QUEUE_HANDLE_HEIGHT,
    windowHeight - insets.top - insets.bottom,
  );
  const [artistBottom, setArtistBottom] = useState(0);
  const [queueRowHeight, setQueueRowHeight] = useState(0);
  const rowHeight = queueRowHeight || QUEUE_ROW_HEIGHT;
  // Peek shows whole rows and stays below the artist, never a clipped row.
  const queuePeekRows = Math.min(
    QUEUE_PEEK_ROWS,
    Math.floor(
      Math.max(
        0,
        windowHeight - insets.bottom - artistBottom - QUEUE_HANDLE_HEIGHT,
      ) / rowHeight,
    ),
  );
  const queuePeekHeight = QUEUE_HANDLE_HEIGHT + queuePeekRows * rowHeight;
  // The mid stop sits halfway between peek and full, in whole rows.
  const queueMidHeight =
    queuePeekHeight +
    Math.floor((queueSheetHeight - queuePeekHeight) / 2 / rowHeight) *
      rowHeight;
  const queueOffsetFor = useCallback(
    (level: QueueLevel) =>
      level === 'full'
        ? 0
        : level === 'peek'
          ? Math.max(0, queueSheetHeight - queuePeekHeight)
          : level === 'mid'
            ? Math.max(0, queueSheetHeight - queueMidHeight)
            : Math.max(0, queueSheetHeight - QUEUE_HANDLE_HEIGHT),
    [queueSheetHeight, queuePeekHeight, queueMidHeight],
  );
  const queueSheetTranslateY = useSharedValue(queueOffsetFor('closed'));
  const queueDragStartY = useRef(0);
  // The shared value is animated on the UI thread, so its JS-side read can lag.
  // Gestures start from this ref instead.
  const queueSettledY = useRef(queueOffsetFor('closed'));
  const [showPaused, setShowPaused] = useState(false);
  // Nothing left to show once similar songs are off.
  if (showPaused && pausedTracks.length === 0) setShowPaused(false);
  const queueScrollY = useRef(0);
  const artistRowRef = useRef<ComponentRef<typeof View>>(null);
  const coverOffset = useSharedValue(0);
  const coverGestureStart = useSharedValue(0);
  // Rest offset and width live on the UI thread so the pan worklet never
  // reads a value that lags behind React's track commit.
  const coverRestOffset = useSharedValue(0);
  const coverWidth = useSharedValue(artworkSize);
  const reducedMotion = useReducedMotion();
  const artworkSizeRef = useRef(artworkSize);
  const previousArtworkSizeRef = useRef(artworkSize);
  const trackKeyRef = useRef(trackKey);
  const lastTrackKeyRef = useRef(trackKey);
  const currentSlotRef = useRef(0);
  const renderedCenterSlotRef = useRef(0);
  const onPreviousRef = useRef(onPrevious);
  const onSwipePreviousRef = useRef(onSwipePrevious);
  const onNextRef = useRef(onNext);
  const onCoverSwipeCommitRef = useRef(onCoverSwipeCommit);

  const pendingCoverTransition = useRef<{
    fromTrackKey: string | null;
    slotDelta: number;
    timeout: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  // Each visible cover keeps a stable strip slot across swipes. The
  // offset and slot shift cancel for surviving covers, so recentering needs no
  // separate animation update and cannot flash between frames.
  const currentCoverKey = trackKey ?? 'current-empty';
  const previousCoverKey = previousCover?.trackKey ?? null;
  const nextCoverKey = nextCover?.trackKey ?? null;
  const [slotsTrackKey, setSlotsTrackKey] = useState<string | null>(trackKey);
  const [coverSlots, setCoverSlots] = useState<Map<string, number>>(() => {
    const initial = new Map<string, number>();
    if (previousCoverKey) initial.set(previousCoverKey, -1);
    initial.set(currentCoverKey, 0);
    if (nextCoverKey) initial.set(nextCoverKey, 1);
    return initial;
  });

  if (slotsTrackKey !== trackKey) {
    const pending = pendingCoverTransition.current;
    const isSwipeChange =
      pending !== null && pending.fromTrackKey === slotsTrackKey;
    const oldCenter = coverSlots.get(slotsTrackKey ?? 'current-empty') ?? 0;
    const center = isSwipeChange
      ? (coverSlots.get(currentCoverKey) ?? oldCenter + pending.slotDelta)
      : oldCenter;
    const nextSlots = new Map<string, number>();
    if (previousCoverKey) {
      nextSlots.set(
        previousCoverKey,
        isSwipeChange
          ? (coverSlots.get(previousCoverKey) ?? center - 1)
          : center - 1,
      );
    }
    nextSlots.set(currentCoverKey, center);
    if (nextCoverKey) {
      nextSlots.set(
        nextCoverKey,
        isSwipeChange
          ? (coverSlots.get(nextCoverKey) ?? center + 1)
          : center + 1,
      );
    }
    setSlotsTrackKey(trackKey);
    setCoverSlots(nextSlots);
  }

  const currentSlot = coverSlots.get(currentCoverKey) ?? 0;
  const restOffset = -currentSlot * artworkSize;
  artworkSizeRef.current = artworkSize;
  trackKeyRef.current = trackKey;
  currentSlotRef.current = currentSlot;
  onPreviousRef.current = onPrevious;
  onSwipePreviousRef.current = onSwipePrevious;
  onNextRef.current = onNext;
  onCoverSwipeCommitRef.current = onCoverSwipeCommit;

  useLayoutEffect(() => {
    coverWidth.value = artworkSize;
    if (previousArtworkSizeRef.current === artworkSize) return;
    previousArtworkSizeRef.current = artworkSize;
    const target = -currentSlotRef.current * artworkSize;
    coverOffset.value = target;
    coverRestOffset.value = target;
  }, [artworkSize, coverOffset, coverRestOffset, coverWidth]);

  const completeCoverSwipe = (swipeLeft: boolean) => {
    const fromTrackKey = trackKeyRef.current;
    const existing = pendingCoverTransition.current;
    // Several swipes can finish before React commits the previous track.
    // Keep accumulating the slot shift so the strip lands on the right cover.
    const previousDelta =
      existing && existing.fromTrackKey === fromTrackKey
        ? existing.slotDelta
        : 0;
    if (existing?.timeout) clearTimeout(existing.timeout);
    const pending = {
      fromTrackKey,
      slotDelta: previousDelta + (swipeLeft ? 1 : -1),
      timeout: null as ReturnType<typeof setTimeout> | null,
    };
    pendingCoverTransition.current = pending;
    onCoverSwipeCommitRef.current?.();

    const restoreIfTrackDidNotChange = () => {
      if (
        pendingCoverTransition.current !== pending ||
        trackKeyRef.current !== pending.fromTrackKey
      ) {
        return;
      }

      if (pending.timeout) clearTimeout(pending.timeout);
      pendingCoverTransition.current = null;
      const target = -currentSlotRef.current * artworkSizeRef.current;
      coverRestOffset.value = target;
      if (reducedMotion) {
        coverOffset.value = target;
        return;
      }

      coverOffset.value = withSpring(target, {
        duration: 300,
        dampingRatio: 1,
      });
    };
    if (swipeLeft) {
      void onNextRef.current();
    } else {
      const swipePrevious = onSwipePreviousRef.current ?? onPreviousRef.current;
      void swipePrevious();
    }

    pending.timeout = setTimeout(restoreIfTrackDidNotChange, 1200);
  };

  useLayoutEffect(() => {
    const pending = pendingCoverTransition.current;
    const trackChanged = lastTrackKeyRef.current !== trackKey;
    const consumedDelta = currentSlot - renderedCenterSlotRef.current;
    lastTrackKeyRef.current = trackKey;
    renderedCenterSlotRef.current = currentSlot;

    if (pending && trackChanged) {
      // One render can catch up with one swipe or with several swipes queued
      // before React committed. Consume only the slot movement this render
      // handled.
      pending.slotDelta -= consumedDelta;
      pending.fromTrackKey = trackKey;
      if (pending.slotDelta === 0) {
        if (pending.timeout) clearTimeout(pending.timeout);
        pendingCoverTransition.current = null;
        // The swipe animation is already heading to this rest offset. Align
        // the shared rest value with the committed slot map.
        coverRestOffset.value = restOffset;
      }
      return;
    }

    if (trackChanged && !pending) {
      // An external change (button, notification, auto-advance) has no slide.
      cancelAnimation(coverOffset);
      coverOffset.value = restOffset;
      coverRestOffset.value = restOffset;
    }
  }, [currentSlot, trackKey, restOffset, coverOffset, coverRestOffset]);

  useEffect(() => {
    const uris = [
      previousCover?.artworkUri,
      artworkUri,
      nextCover?.artworkUri,
    ].filter((uri): uri is string => Boolean(uri));
    if (uris.length === 0) return;
    void Image.prefetch(uris, { cachePolicy: 'memory-disk' }).catch(() => {});
  }, [previousCover?.artworkUri, artworkUri, nextCover?.artworkUri]);

  useEffect(
    () => () => {
      const pending = pendingCoverTransition.current;
      if (pending?.timeout) clearTimeout(pending.timeout);
    },
    [],
  );

  const canSwipePrevious = previousCover !== null;
  const canSwipeNext = nextCover !== null;
  const coverSwipe = {
    coverOffset,
    coverGestureStart,
    coverRestOffset,
    coverWidth,
    canSwipeNext,
    canSwipePrevious,
    reducedMotion,
    completeCoverSwipe,
  };
  const coverPanGesture = useCoverSwipe(coverSwipe, 8, 30);
  // Lyrics scroll up and down, so only a clearly sideways drag changes song.
  const lyricsPanGesture = useCoverSwipe(coverSwipe, 24, 12);
  const lyricsSlideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: coverOffset.value - coverRestOffset.value }],
  }));
  const queueSheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: queueSheetTranslateY.value }],
  }));

  const settleQueueSheet = useCallback(
    (level: QueueLevel) => {
      const target = queueOffsetFor(level);
      queueSettledY.current = target;
      queueSheetTranslateY.value = withTiming(target, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
      });
    },
    [queueOffsetFor, queueSheetTranslateY],
  );

  useEffect(() => {
    settleQueueSheet(queueSheetLevel);
  }, [queueSheetLevel, settleQueueSheet]);

  // The player stays mounted while collapsed. Reopen it with the queue shut.
  useEffect(() => {
    if (isExpanded) return;
    settleQueueSheet('closed');
    setQueueSheetLevel('closed');
    setIsQueueDragging(false);
  }, [isExpanded, settleQueueSheet]);

  useEffect(() => {
    if (!isQueueOpen) queueScrollY.current = 0;
  }, [isQueueOpen]);

  // Hit testing already limits this responder to the sheet's subtree, so any
  // vertical drag that reaches it belongs to the queue.
  const ownsQueueDrag = useCallback(
    (gesture: { dy: number; dx: number }) => {
      if (Math.abs(gesture.dy) <= 8) return false;
      if (Math.abs(gesture.dy) <= Math.abs(gesture.dx)) return false;
      if (queueSheetLevel !== 'full') return true;
      return gesture.dy > 0 && queueScrollY.current <= 0;
    },
    [queueSheetLevel],
  );

  const queuePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          ownsQueueDrag(gesture),
        onMoveShouldSetPanResponder: (_event, gesture) =>
          ownsQueueDrag(gesture),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          cancelAnimation(queueSheetTranslateY);
          queueDragStartY.current = queueSettledY.current;
          setIsQueueDragging(true);
        },
        onPanResponderMove: (_event, gesture) => {
          const closedY = queueOffsetFor('closed');
          queueSheetTranslateY.value = Math.max(
            0,
            Math.min(closedY, queueDragStartY.current + gesture.dy),
          );
        },
        onPanResponderRelease: (_event, gesture) => {
          const closedY = queueOffsetFor('closed');
          const currentY = Math.max(
            0,
            Math.min(closedY, queueDragStartY.current + gesture.dy),
          );
          const snaps: { level: QueueLevel; y: number }[] = [
            { level: 'full', y: 0 },
            { level: 'mid', y: queueOffsetFor('mid') },
            { level: 'peek', y: queueOffsetFor('peek') },
            { level: 'closed', y: closedY },
          ];
          const nearestSnap = snaps.reduce((nearest, snap) =>
            Math.abs(snap.y - currentY) < Math.abs(nearest.y - currentY)
              ? snap
              : nearest,
          );
          const nextLevel =
            gesture.vy < -0.75
              ? 'full'
              : gesture.vy > 0.75
                ? 'closed'
                : nearestSnap.level;
          // Snap explicitly: a release that keeps the same level emits no state change,
          // which would otherwise leave the sheet where the finger lifted.
          settleQueueSheet(nextLevel);
          setQueueSheetLevel(nextLevel);
          setIsQueueDragging(false);
        },
        onPanResponderTerminate: () => {
          settleQueueSheet(queueSheetLevel);
          setIsQueueDragging(false);
        },
      }),
    [
      ownsQueueDrag,
      queueOffsetFor,
      queueSheetLevel,
      queueSheetTranslateY,
      settleQueueSheet,
    ],
  );

  const lyrics = useTrackLyrics(trackKey);
  const { preferences, updatePreferences } = usePreferences();
  const lyricsOpen = isExpanded && preferences.showLyrics && lyrics !== null;
  const toggleLyrics = () =>
    void updatePreferences({ showLyrics: !preferences.showLyrics });
  useEffect(() => {
    const guard = lyricsGuard.current;
    // Under the queue sheet, Back keeps its usual meaning.
    guard.close =
      lyricsOpen && !isQueueOpen
        ? () => void updatePreferences({ showLyrics: false })
        : null;
    // An overlay that goes away never reports the finger lifting.
    if (!lyricsOpen) guard.touching = false;
    return () => {
      guard.close = null;
    };
  }, [lyricsOpen, isQueueOpen, lyricsGuard, updatePreferences]);

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1">
      <View
        style={{ height: PLAYER_HEADER_HEIGHT }}
        className="flex-row items-center overflow-hidden px-4"
      >
        <IconButton
          icon={{
            ios: 'chevron.down',
            android: 'keyboard_arrow_down',
            web: 'keyboard_arrow_down',
          }}
          accessibilityLabel="Collapse player"
          accessibilityHint="Swiping down also collapses the player"
          onPress={onCollapse}
        />
        <View className="flex-1 flex-row items-center justify-center gap-1.5">
          {isSimilarQueue && !notice ? (
            <SymbolView
              name={{
                ios: 'music.note.list',
                android: 'queue_music',
                web: 'queue_music',
              }}
              size={ICON_SIZES.small}
              tintColor={colors.primary}
            />
          ) : null}
          <Text
            accessibilityLiveRegion={notice ? 'polite' : 'none'}
            numberOfLines={1}
            className="shrink text-center text-label-medium font-medium text-on-surface-variant"
          >
            {notice ??
              (queueLabel
                ? isShuffling
                  ? `Shuffled · ${queueLabel}`
                  : queueLabel
                : '')}
          </Text>
        </View>
        <View
          style={{ width: 48, height: 48 }}
          className="items-center justify-center"
        >
          {playerActions.length > 0 ? (
            <FilterDropdown
              label="More"
              options={playerActions.map(action => action.label)}
              selectedIndex={-1}
              onSelect={index => playerActions[index]?.onPress()}
              accessibilityLabel="Player actions"
              icon={{ ios: 'ellipsis', android: 'more_vert', web: 'more_vert' }}
              iconColor={colors.onSurface}
            />
          ) : null}
        </View>
      </View>

      <View
        className="flex-1 items-center justify-center px-8 py-6"
        style={{ paddingBottom: PLAYER_HEADER_HEIGHT + spacing.lg }}
      >
        {/* The lyrics are siblings of the gesture, so touching them never
            swipes the cover. */}
        <View style={{ width: artworkSize, height: artworkSize }}>
          <GestureDetector gesture={coverPanGesture}>
            <View
              className="overflow-hidden rounded-md3-lg bg-surface-container-high"
              style={{ width: artworkSize, height: artworkSize }}
            >
              {previousCover && previousCoverKey ? (
                <CoverLayer
                  key={previousCoverKey}
                  uri={previousCover.artworkUri}
                  size={artworkSize}
                  colors={colors}
                  slot={coverSlots.get(previousCoverKey) ?? currentSlot - 1}
                  offset={coverOffset}
                />
              ) : null}
              <CoverLayer
                key={currentCoverKey}
                uri={artworkUri}
                size={artworkSize}
                colors={colors}
                slot={currentSlot}
                offset={coverOffset}
              />
              {nextCover && nextCoverKey ? (
                <CoverLayer
                  key={nextCoverKey}
                  uri={nextCover.artworkUri}
                  size={artworkSize}
                  colors={colors}
                  slot={coverSlots.get(nextCoverKey) ?? currentSlot + 1}
                  offset={coverOffset}
                />
              ) : null}
            </View>
          </GestureDetector>
          {lyrics ? (
            <LyricsOverlay
              trackKey={trackKey}
              swipeGesture={lyricsPanGesture}
              slideStyle={lyricsSlideStyle}
              lyrics={lyrics}
              open={lyricsOpen}
              onToggle={toggleLyrics}
              artworkUri={artworkUri}
              size={artworkSize}
              onSeek={onSeek}
              onTouchingChange={touching => {
                lyricsGuard.current.touching = touching;
              }}
            />
          ) : null}
        </View>

        <View className="mt-8 w-full">
          <View className="flex-row items-center gap-2">
            <View className="min-w-0 flex-1">
              <MarqueeText textClassName="text-title-large font-semibold tracking-tight text-on-surface">
                {title}
              </MarqueeText>
            </View>
            <View className="flex-row">
              {onPlaySimilar ? (
                <IconButton
                  icon={{
                    ios: 'music.note.list',
                    android: 'queue_music',
                    web: 'queue_music',
                  }}
                  size={40}
                  variant={isSimilarQueue ? 'active' : 'standard'}
                  selected={isSimilarQueue}
                  accessibilityLabel={
                    isSimilarQueue
                      ? 'Turn off similar songs'
                      : 'Play similar songs'
                  }
                  accessibilityHint={
                    isSimilarQueue
                      ? 'Returns to the previous queue'
                      : 'Replaces the upcoming queue with similar songs'
                  }
                  onPress={isSimilarQueue ? onStopSimilar : onPlaySimilar}
                />
              ) : null}
              {onToggleFavorite ? (
                <IconButton
                  key={isFavorite ? 'favorite-filled' : 'favorite-outline'}
                  icon={{
                    ios: isFavorite ? 'star.fill' : 'star',
                    android: isFavorite ? 'star' : 'star_border',
                    web: isFavorite ? 'star' : 'star_border',
                  }}
                  size={40}
                  variant="standard"
                  weight={isFavorite ? FILLED_SYMBOL_WEIGHT : undefined}
                  tintColor={
                    isFavorite ? colors.primary : colors.onSurfaceVariant
                  }
                  accessibilityLabel={
                    isFavorite ? 'Remove from Favorites' : 'Add to Favorites'
                  }
                  accessibilityHint="Toggles this song in the Favorites playlist"
                  onPress={onToggleFavorite}
                />
              ) : null}
            </View>
          </View>
          <View className="mt-1">
            <View
              ref={artistRowRef}
              className="flex-row flex-wrap items-center"
              onLayout={() => {
                // onLayout is parent-relative. The cap uses window space.
                artistRowRef.current?.measureInWindow((_x, y, _w, height) => {
                  if (height > 0) setArtistBottom(y + height);
                });
              }}
            >
              {artistLinks.length > 0 ? (
                artistLinks.map((linkedArtist, index) => (
                  <Fragment key={linkedArtist.id}>
                    {index > 0 ? (
                      <Text className="text-title-medium font-medium text-on-surface-variant">
                        {', '}
                      </Text>
                    ) : null}
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`Open artist ${linkedArtist.name}`}
                      onPress={() => onOpenArtist(linkedArtist.id)}
                    >
                      <Text
                        className="text-title-medium font-medium text-on-surface-variant"
                        numberOfLines={1}
                      >
                        {linkedArtist.name}
                      </Text>
                    </Pressable>
                  </Fragment>
                ))
              ) : (
                <Text
                  className="text-title-medium font-medium text-on-surface-variant"
                  numberOfLines={1}
                >
                  {artist}
                </Text>
              )}
            </View>

            <View className="h-6 w-full justify-center overflow-hidden">
              {album ? (
                album.id ? (
                  <Pressable
                    className="w-full"
                    accessibilityRole="link"
                    accessibilityLabel={`Open album ${album.title}`}
                    onPress={() => onOpenAlbum(album.id as string)}
                  >
                    <Text
                      className="w-full text-title-medium font-medium text-on-surface-variant"
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {album.title}
                    </Text>
                  </Pressable>
                ) : (
                  <Text
                    className="w-full text-title-medium font-medium text-on-surface-variant"
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {album.title}
                  </Text>
                )
              ) : null}
            </View>
          </View>
        </View>

        <View className="mt-8 w-full flex-row items-center">
          <IconButton
            icon={{ ios: 'shuffle', android: 'shuffle', web: 'shuffle' }}
            variant={isShuffling ? 'active' : 'standard'}
            selected={isShuffling}
            accessibilityLabel={
              isShuffling ? 'Turn shuffle off' : 'Turn shuffle on'
            }
            onPress={onShuffle}
            iconSize={20}
          />

          <View className="flex-1 flex-row items-center justify-center gap-3">
            <IconButton
              icon={{
                ios: 'backward.end.fill',
                android: 'skip_previous',
                web: 'skip_previous',
              }}
              variant="tonal"
              accessibilityLabel="Previous track"
              disabled={isLoading}
              onPress={onPrevious}
              iconSize={24}
            />
            <PlayButton
              variant="circle"
              tone="tonal"
              size={64}
              iconSize={ICON_SIZES.xlarge}
              isPlaying={isPlaying}
              disabled={isLoading}
              onPress={onToggle}
              accessibilityLabel={
                isPlaying ? 'Pause playback' : 'Resume playback'
              }
            />
            <IconButton
              icon={{
                ios: 'forward.end.fill',
                android: 'skip_next',
                web: 'skip_next',
              }}
              variant="tonal"
              accessibilityLabel="Next track"
              disabled={isLoading}
              onPress={onNext}
              iconSize={24}
            />
          </View>
          <IconButton
            icon={
              repeatMode === 'one'
                ? { ios: 'repeat.1', android: 'repeat_one', web: 'repeat_one' }
                : { ios: 'repeat', android: 'repeat', web: 'repeat' }
            }
            variant={repeatMode !== 'off' ? 'active' : 'standard'}
            selected={repeatMode !== 'off'}
            accessibilityLabel={
              repeatMode === 'off'
                ? 'Repeat current track once'
                : repeatMode === 'one'
                  ? 'Repeat all tracks'
                  : 'Turn repeat off'
            }
            onPress={onLoop}
            iconSize={20}
          />
        </View>

        <SeekBarWithProgress
          durationSeconds={durationSeconds}
          onSeek={onSeek}
          colors={colors}
          frozen={progressFrozen}
        />
      </View>
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: insets.bottom,
          left: 0,
          zIndex: 10,
          overflow: 'hidden',
        }}
      >
        <Animated.View
          {...queuePanResponder.panHandlers}
          style={[
            {
              position: 'absolute',
              right: 0,
              bottom: 0,
              left: 0,
              height: queueSheetHeight,
              elevation: 20,
              overflow: 'hidden',
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              backgroundColor: colors.surfaceContainer,
            },
            queueSheetAnimatedStyle,
          ]}
        >
          <View style={{ height: QUEUE_HANDLE_HEIGHT }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isQueueOpen ? 'Hide upcoming queue' : 'Show upcoming queue'
              }
              accessibilityHint="Drag this handle up to expand the queue"
              onPress={() => {
                setIsQueueDragging(false);
                setQueueSheetLevel(isQueueOpen ? 'closed' : 'peek');
              }}
              className="h-full items-center justify-center"
              android_ripple={{ color: rippleColor }}
            >
              <View
                className="mb-1.5 h-1 w-9 rounded-md3-full"
                style={{ backgroundColor: colors.outlineVariant }}
              />
              <View className="flex-row items-center justify-center gap-2 px-4">
                <SymbolView
                  name={
                    !isQueueOpen
                      ? {
                          ios: 'chevron.up',
                          android: 'keyboard_arrow_up',
                          web: 'keyboard_arrow_up',
                        }
                      : {
                          ios: 'chevron.down',
                          android: 'keyboard_arrow_down',
                          web: 'keyboard_arrow_down',
                        }
                  }
                  tintColor={colors.onSurfaceVariant}
                />
                <Text className="text-label-large font-semibold text-on-surface">
                  Up next
                </Text>
                <Text className="text-label-medium text-on-surface-variant">
                  {queueTracks.length}
                </Text>
              </View>
            </Pressable>
          </View>
          {isQueueOpen &&
          (queueTracks.length > 0 || pausedTracks.length > 0) ? (
            <FlatList
              style={{ flex: 1 }}
              {...LIBRARY_LIST_PROPS}
              removeClippedSubviews={false}
              maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
              getItemLayout={fixedItemLayout(rowHeight)}
              data={showPaused ? pausedTracks : queueTracks}
              ListHeaderComponent={
                pausedTracks.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showPaused }}
                    onPress={() => setShowPaused(shown => !shown)}
                    android_ripple={{ color: rippleColor }}
                    className="min-h-14 flex-row items-center gap-3 px-5 py-2"
                  >
                    <View className="h-10 w-10 items-center justify-center rounded-md3-sm bg-surface-container-high">
                      <SymbolView
                        name={{
                          ios: 'pause.fill',
                          android: 'pause',
                          web: 'pause',
                        }}
                        size={ICON_SIZES.small}
                        tintColor={colors.onSurfaceVariant}
                      />
                    </View>
                    <Text className="flex-1 text-body-medium font-medium text-on-surface">
                      Your queue (paused) · {pausedTracks.length}
                    </Text>
                    <SymbolView
                      name={
                        showPaused
                          ? {
                              ios: 'chevron.up',
                              android: 'keyboard_arrow_up',
                              web: 'keyboard_arrow_up',
                            }
                          : {
                              ios: 'chevron.down',
                              android: 'keyboard_arrow_down',
                              web: 'keyboard_arrow_down',
                            }
                      }
                      tintColor={colors.onSurfaceVariant}
                    />
                  </Pressable>
                ) : undefined
              }
              keyExtractor={track => `${track.uri}-${track.queueIndex}`}
              contentContainerStyle={{ paddingBottom: spacing.xl }}
              scrollEventThrottle={16}
              onScroll={event => {
                queueScrollY.current = event.nativeEvent.contentOffset.y;
              }}
              renderItem={({ item: track, index }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${track.paused ? 'Paused:' : 'Play'} ${track.title} by ${track.artist}${
                    track.recommended ? ', ListenBrainz pick' : ''
                  }`}
                  disabled={track.paused}
                  onLayout={
                    index === 0
                      ? event =>
                          setQueueRowHeight(event.nativeEvent.layout.height)
                      : undefined
                  }
                  onPress={() => {
                    onSelectQueueTrack(track.queueIndex);
                  }}
                  unstable_pressDelay={LIST_PRESS_DELAY_MS}
                  style={({ pressed }) =>
                    pressed || track.paused ? { opacity: 0.6 } : undefined
                  }
                  className="min-h-14 flex-row items-center gap-3 px-5 py-2"
                >
                  {track.artworkUri ? (
                    <Image
                      source={{ uri: track.artworkUri }}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: radius.sm,
                      }}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View className="h-10 w-10 items-center justify-center rounded-md3-sm bg-surface-container-high">
                      <SymbolView
                        name={{
                          ios: 'music.note',
                          android: 'music_note',
                          web: 'music_note',
                        }}
                        size={ICON_SIZES.small}
                        tintColor={colors.onSurfaceVariant}
                      />
                    </View>
                  )}
                  <View className="flex-1">
                    <View className="flex-row items-center gap-1.5">
                      <Text
                        className="shrink text-body-medium font-medium text-on-surface"
                        numberOfLines={1}
                      >
                        {track.title}
                      </Text>
                      {track.recommended ? <PickChip colors={colors} /> : null}
                    </View>
                    <Text
                      className="mt-0.5 text-body-small leading-4 text-on-surface-variant"
                      numberOfLines={1}
                    >
                      {track.artist}
                    </Text>
                  </View>
                  {track.durationSeconds != null ? (
                    <Text className="ml-3 text-label-medium text-on-surface-variant">
                      {formatTime(track.durationSeconds)}
                    </Text>
                  ) : null}
                </Pressable>
              )}
            />
          ) : isQueueOpen ? (
            <Text className="px-5 py-4 text-body-medium text-on-surface-variant">
              No upcoming tracks
            </Text>
          ) : null}
        </Animated.View>
      </View>
      {/* The nav bar sits below the clipped sheet, so fill it with the sheet color. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          left: 0,
          height: insets.bottom,
          zIndex: 10,
          backgroundColor: colors.surfaceContainer,
        }}
      />
    </SafeAreaView>
  );
}
