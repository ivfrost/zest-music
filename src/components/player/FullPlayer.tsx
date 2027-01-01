import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import {
  type ComponentRef,
  Fragment,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { audioEngine } from '@/audio/audioEngine';
import { FilterDropdown } from '@/components/FilterDropdown';
import { IconButton } from '@/components/IconButton';
import { MarqueeText } from '@/components/MarqueeText';
import { PlayButton } from '@/components/PlayButton';
import { SongInfoDialog } from '@/components/player/SongInfoDialog';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { useFadeSwap } from '@/hooks/useFadeSwap';
import type { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { usePlaybackPosition } from '@/hooks/usePlaybackState';
import { usePreferences } from '@/hooks/usePreferences';
import { useSongDetails } from '@/hooks/useSongDetails';
import { useSongTranslation } from '@/hooks/useSongTranslation';
import { useTrackLyrics } from '@/hooks/useTrackLyrics';
import { qualityLabel } from '@/lib/audioQuality';
import { openExternalSearch } from '@/lib/externalSearch';
import {
  LIBRARY_LIST_PROPS,
  LIST_PRESS_DELAY_MS,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { FILLED_SYMBOL_WEIGHT } from '@/lib/symbolWeights';
import { radius, spacing, type } from '@/theme';
import { pressSpring } from '@/theme/motion';
import type { RepeatMode } from '@/types/playback';
import type { Song } from '@/types/songs';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { type CoverQueue, CoverStrip } from './CoverStrip';
import { LanguageButton } from './LanguageButton';
import { type LyricsGuard, LyricsOverlay } from './LyricsOverlay';

type MaterialColors = ReturnType<typeof useMaterialTheme>['colors'];

const QUEUE_HANDLE_HEIGHT = 68;
const PLAYER_HEADER_HEIGHT = 48 + spacing.sm * 2;
const TITLE_LINE_HEIGHT = type.titleLarge[1];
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
  /** The library song on screen, if it is one. */
  song?: Song;
  artist: string;
  artistLinks: readonly PlayerArtist[];
  /** `id` is null when the playing file is no longer in the library. */
  album: { id: string | null; title: string } | null;
  artworkUri: string | null;
  /** The playing track, whose lyrics are shown. */
  trackKey: string | null;
  queueCovers: CoverQueue;
  queueLabel: string;
  artworkSize: number;
  isPlaying: boolean;
  isShuffling: boolean;
  repeatMode: RepeatMode;
  durationSeconds: number;
  onShuffle: () => void;
  onLoop: () => void;
  onPrevious: () => void | Promise<void>;
  onToggle: () => void;
  onNext: () => void | Promise<void>;
  canSkipPrevious: boolean;
  canSkipNext: boolean;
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
  /** The artwork was swiped to another queue position and has landed. */
  onSettleSlot: (slot: number) => void;
  onQueueTouch: (isTouching: boolean) => void;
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
  trackUri,
  badge,
}: {
  trackUri: string | null;
  /** Source and quality, centred between the two times. */
  badge?: string;
  positionSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
  colors: MaterialColors;
}) {
  const [draftFraction, setDraftFraction] = useState<number | null>(null);
  const widthRef = useRef(0);
  const durationRef = useRef(durationSeconds);
  const onSeekRef = useRef(onSeek);
  const trackUriRef = useRef(trackUri);
  trackUriRef.current = trackUri;
  /** The track a drag started on; it must not seek the one that follows. */
  const dragTrackRef = useRef<string | null>(null);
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

  // A new track starts clean, whatever was being dragged or awaited.
  useEffect(() => {
    clearHoldTimer();
    if (pendingSeekTimer.current) clearTimeout(pendingSeekTimer.current);
    pendingSeekTimer.current = null;
    pendingSeekFraction.current = null;
    fineScrubbingRef.current = false;
    setFineScrubbing(false);
    setDraftFraction(null);
  }, [trackUri]);

  const canDrag = () =>
    durationRef.current > 0 && audioEngine.canSeek(trackUriRef.current);
  const isStaleDrag = () => dragTrackRef.current !== trackUriRef.current;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: canDrag,
        onMoveShouldSetPanResponderCapture: canDrag,
        onStartShouldSetPanResponder: canDrag,
        onMoveShouldSetPanResponder: canDrag,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: event => {
          dragTrackRef.current = trackUriRef.current;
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
          if (isStaleDrag()) return;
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
          if (isStaleDrag()) return;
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
    if (!audioEngine.canSeek(trackUri)) return;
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
        {badge ? (
          // Absolute, so the row and the player keep their height.
          <Text
            numberOfLines={1}
            pointerEvents="none"
            className="absolute inset-x-14 text-center text-label-medium text-on-surface-variant"
          >
            {badge}
          </Text>
        ) : null}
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
  isShown,
  badge,
}: Pick<FullPlayerProps, 'durationSeconds' | 'onSeek' | 'colors'> & {
  isShown: boolean;
  badge?: string;
}) {
  const positionSeconds = usePlaybackPosition(isShown);
  const trackUri = useSyncExternalStore(
    audioEngine.subscribe,
    () => audioEngine.getSnapshot().currentUri,
  );

  return (
    <SeekBar
      trackUri={trackUri}
      positionSeconds={positionSeconds}
      durationSeconds={durationSeconds}
      onSeek={onSeek}
      colors={colors}
      badge={badge}
    />
  );
}

export function FullPlayer({
  isExpanded,
  title,
  song,
  artist,
  artistLinks,
  album,
  artworkUri,
  trackKey,
  queueCovers,
  onSettleSlot,
  queueLabel,
  artworkSize,
  isPlaying,
  isShuffling,
  repeatMode,
  durationSeconds,
  onShuffle,
  onLoop,
  onPrevious,
  onToggle,
  onNext,
  canSkipPrevious,
  canSkipNext,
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
  onQueueTouch,
  colors,
  rippleColor,
}: FullPlayerProps) {
  const details = useSongDetails(trackKey);
  const badge = [
    details.origin?.site,
    details.song ? qualityLabel(details.song) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  /** The song the info sheet opened on; it stays when the track changes. */
  const [infoUri, setInfoUri] = useState<string | null>(null);
  const youtubeQuery = [title, artist]
    .filter(value => value && value !== 'Unknown Artist')
    .join(' ');
  const playerActions = [
    ...(Platform.OS === 'android' && trackKey
      ? [{ label: 'Song info', onPress: () => setInfoUri(trackKey) }]
      : []),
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
  const [bodyTop, setBodyTop] = useState(0);
  const [coverTop, setCoverTop] = useState(0);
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
  const artistRowRef = useRef<ComponentRef<typeof View>>(null);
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

  // Only the handle moves the sheet, so the list keeps its own vertical drags.
  const queuePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        // Capture, so a drag takes over from the handle's Pressable.
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          Math.abs(gesture.dy) > 8 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx),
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
    [queueOffsetFor, queueSheetLevel, queueSheetTranslateY, settleQueueSheet],
  );

  const lyrics = useTrackLyrics(trackKey);
  const translation = useSongTranslation(
    song?.uri === trackKey ? song : undefined,
    lyrics,
    isExpanded,
  );
  // Originals stay. Their translations fade in beside them, and out.
  const shownTitle = useFadeSwap(
    translation.title,
    translation.title ?? '',
    trackKey ?? '',
  );
  const shownNames = useFadeSwap(
    { artists: translation.artistNames, album: translation.albumTitle },
    JSON.stringify([translation.artistNames, translation.albumTitle]),
    trackKey ?? '',
  );
  const albumLabel = album ? (shownNames.value.album ?? album.title) : '';
  const shownLyrics = useFadeSwap(
    translation.holding ? undefined : (translation.lyrics ?? lyrics),
    translation.lyrics ? 'translated' : 'original',
    // Lines released after a wait arrive with the song's own fade.
    `${trackKey}${translation.holding ? ':held' : ''}`,
  );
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
          {isSimilarQueue ? (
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
            numberOfLines={1}
            className="shrink text-center text-label-medium font-medium text-on-surface-variant"
          >
            {queueLabel
              ? isShuffling
                ? `Shuffled · ${queueLabel}`
                : queueLabel
              : ''}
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

      {/* A snackbar between the header label and the artwork. */}
      {notice ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 items-center justify-center"
          style={{
            // The label sits mid-header, and is about 16 tall.
            top: bodyTop - PLAYER_HEADER_HEIGHT / 2 + 8,
            height: coverTop + PLAYER_HEADER_HEIGHT / 2 - 8,
            // Sits a little nearer the artwork than the label.
            paddingTop: 18,
            zIndex: 10,
          }}
        >
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(140)}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            className="rounded-md3-full bg-inverse-surface px-5 py-2"
            style={{ elevation: 6 }}
          >
            <Text className="text-label-large font-medium text-inverse-on-surface">
              {notice}
            </Text>
          </Animated.View>
        </View>
      ) : null}

      <View
        onLayout={event => setBodyTop(event.nativeEvent.layout.y)}
        className="flex-1 items-center justify-center px-8 py-6"
        style={{ paddingBottom: PLAYER_HEADER_HEIGHT + spacing.lg }}
      >
        <View
          className="self-stretch items-center"
          onLayout={event => setCoverTop(event.nativeEvent.layout.y)}
        >
          <CoverStrip
            // A new queue starts from a fresh strip.
            queue={queueCovers}
            artworkUri={artworkUri}
            size={artworkSize}
            colors={colors}
            onSettle={onSettleSlot}
            blurred={lyricsOpen}
          >
            {({ gesture }) => (
              <>
                {lyrics !== null ? (
                  <LyricsOverlay
                    trackKey={trackKey}
                    swipeGesture={gesture}
                    lyrics={shownLyrics.value ?? undefined}
                    linesStyle={shownLyrics.style}
                    open={lyricsOpen}
                    onToggle={toggleLyrics}
                    size={artworkSize}
                    onSeek={onSeek}
                    onTouchingChange={touching => {
                      lyricsGuard.current.touching = touching;
                    }}
                  />
                ) : null}
                {translation.visible ? (
                  <LanguageButton
                    key={trackKey}
                    translation={translation}
                    onLeave={onCollapse}
                  />
                ) : null}
              </>
            )}
          </CoverStrip>
        </View>

        {/* The line under the title is always there, so a translation never
            moves what is below. The smaller top margin pays for it. */}
        <View className="mt-5 w-full">
          <View>
            <View style={{ height: TITLE_LINE_HEIGHT }}>
              <MarqueeText textClassName="text-title-large font-semibold tracking-tight text-on-surface">
                {title}
              </MarqueeText>
            </View>
            <View style={{ height: 24 }}>
              {shownTitle.value && shownTitle.value !== title ? (
                <Animated.View style={shownTitle.style}>
                  <MarqueeText textClassName="text-title-medium text-on-surface-variant">
                    {shownTitle.value}
                  </MarqueeText>
                </Animated.View>
              ) : null}
            </View>
          </View>
          {/* The buttons center on the artist and album together. */}
          <View
            pointerEvents="box-none"
            className="flex-row items-center gap-2"
          >
            {/* Padding with a matching negative margin: room for the links'
                slop without moving anything. The boxes pass other touches on. */}
            <Animated.View
              pointerEvents="box-none"
              className="min-w-0 flex-1"
              style={[
                {
                  marginTop: -4,
                  paddingTop: 8,
                  marginBottom: -24,
                  paddingBottom: 24,
                },
                shownNames.style,
              ]}
            >
              <View
                ref={artistRowRef}
                pointerEvents="box-none"
                className="flex-row flex-wrap items-center"
                style={{ marginTop: -8, paddingTop: 8 }}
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
                        hitSlop={{ top: 8 }}
                        onPress={() => onOpenArtist(linkedArtist.id)}
                      >
                        <Text
                          className="text-title-medium font-medium text-on-surface-variant"
                          numberOfLines={1}
                        >
                          {shownNames.value.artists[linkedArtist.id] ??
                            linkedArtist.name}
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

              <View
                pointerEvents="box-none"
                className="w-full"
                style={{ height: 48, marginBottom: -24 }}
              >
                {album ? (
                  album.id ? (
                    <Pressable
                      className="w-full"
                      accessibilityRole="link"
                      accessibilityLabel={`Open album ${album.title}`}
                      hitSlop={{ bottom: 24 }}
                      onPress={() => onOpenAlbum(album.id as string)}
                    >
                      <Text
                        className="w-full text-title-medium font-medium text-on-surface-variant"
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {albumLabel}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text
                      className="w-full text-title-medium font-medium text-on-surface-variant"
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {albumLabel}
                    </Text>
                  )
                ) : null}
              </View>
            </Animated.View>
            {/* The names start 4 lower than their box, so the buttons do too. */}
            <View className="mt-1 flex-row items-center">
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
              disabled={!canSkipPrevious}
              onPress={onPrevious}
              iconSize={24}
            />
            <PlayButton
              variant="circle"
              tone="tonal"
              size={64}
              iconSize={ICON_SIZES.xlarge}
              isPlaying={isPlaying}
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
              disabled={!canSkipNext}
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
          isShown={isExpanded}
          durationSeconds={durationSeconds}
          onSeek={onSeek}
          colors={colors}
          badge={badge}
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
          onTouchStart={() => onQueueTouch(true)}
          onTouchEnd={() => onQueueTouch(false)}
          onTouchCancel={() => onQueueTouch(false)}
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
          <View
            {...queuePanResponder.panHandlers}
            style={{ height: QUEUE_HANDLE_HEIGHT }}
          >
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
              // Below full, the sheet's foot is off screen; pad past it so
              // the last rows can still scroll into view.
              contentContainerStyle={{
                paddingBottom: spacing.xl + queueOffsetFor(queueSheetLevel),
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
      {infoUri ? (
        <SongInfoDialog uri={infoUri} onClose={() => setInfoUri(null)} />
      ) : null}
    </SafeAreaView>
  );
}
