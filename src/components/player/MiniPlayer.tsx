import { MarqueeText } from '@/components/MarqueeText';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { useAudioProgress } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { PRESS_SCALE_ROW } from '@/theme/motion';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { IconButton } from '../IconButton';
import { PlayButton } from '../PlayButton';
import { PressableScale } from '../PressableScale';

type MiniPlayerProps = {
  title: string;
  artist: string;
  artworkUri: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  hasTrack: boolean;
  isSimilarQueue: boolean;
  durationSeconds: number;
  onToggle: () => void;
  onNext: () => void;
  canSkipNext: boolean;
  onSearch: () => void;
  onExpand?: () => void;
  onLocate?: () => void;
  iconColor: string;
  rippleColor: string;
};

/** Isolated so position ticks do not re-render the bar's controls. */
function PlaybackProgress({ durationSeconds }: { durationSeconds: number }) {
  const { positionSeconds } = useAudioProgress();
  const fraction =
    durationSeconds > 0
      ? Math.min(1, Math.max(0, positionSeconds / durationSeconds))
      : 0;
  const animatedFraction = useSharedValue(fraction);
  const lastTickAt = useRef(0);

  useEffect(() => {
    const now = Date.now();
    // Native ticks are coarse. Spread each new position across the time between
    // previous ticks, so the bar creeps instead of jumping.
    const elapsed = lastTickAt.current ? now - lastTickAt.current : 500;
    lastTickAt.current = now;

    if (fraction < animatedFraction.value) {
      // A new track or a backwards seek: rewind immediately.
      animatedFraction.value = fraction;
      return;
    }

    animatedFraction.value = withTiming(fraction, {
      duration: Math.min(1000, Math.max(250, elapsed)),
      easing: Easing.linear,
    });
  }, [animatedFraction, fraction]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${animatedFraction.value * 100}%`,
  }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Playback progress"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      className="absolute top-1 left-4 right-4 overflow-hidden rounded-md3-full bg-outline-variant"
      style={{ height: 3 }}
    >
      <Animated.View
        className="h-full rounded-md3-full bg-primary"
        style={fillStyle}
      />
    </View>
  );
}

export function MiniPlayerContent({
  title,
  artist,
  artworkUri,
  isPlaying,
  isLoading,
  hasTrack,
  isSimilarQueue,
  durationSeconds,
  onToggle,
  onNext,
  canSkipNext,
  onSearch,
  onExpand,
  onLocate,
  iconColor,
  rippleColor,
}: MiniPlayerProps) {
  const { colors } = useMaterialTheme();
  const trackLabel = (
    <View className="flex-1 flex-row items-center">
      <View className="mr-3 h-11 w-11 items-center justify-center overflow-hidden rounded-md3-sm bg-surface-container-highest">
        {artworkUri ? (
          <Image
            accessible={false}
            source={{ uri: artworkUri }}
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
            tintColor={iconColor}
          />
        )}
      </View>
      <View className="flex-1 justify-center">
        <View className="flex-row items-center gap-1">
          {isSimilarQueue ? (
            <SymbolView
              name={{
                ios: 'music.note.list',
                android: 'queue_music',
                web: 'queue_music',
              }}
              size={ICON_SIZES.small}
              tintColor={colors.primary}
              accessibilityLabel="Similar songs"
            />
          ) : null}
          <View className="min-w-0 flex-1">
            <MarqueeText textClassName="text-body-large font-medium text-on-surface">
              {title}
            </MarqueeText>
          </View>
        </View>
        <MarqueeText
          containerClassName="mt-0.5"
          textClassName="text-body-medium text-on-surface-variant"
        >
          {artist}
        </MarqueeText>
      </View>
    </View>
  );

  return (
    <View
      className="flex-1 flex-row items-center px-4"
      style={{ paddingTop: 6.5, paddingBottom: 4 }}
    >
      {hasTrack && (onExpand || onLocate) ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={
            onExpand
              ? `Expand player: ${title} by ${artist}`
              : `${title} by ${artist}`
          }
          accessibilityHint={
            onLocate ? 'Long press to locate in Songs' : undefined
          }
          onPress={onExpand}
          onLongPress={onLocate}
          className="flex-1"
          android_ripple={onExpand ? { color: rippleColor } : undefined}
          pressedScale={PRESS_SCALE_ROW}
        >
          {trackLabel}
        </PressableScale>
      ) : (
        <View className="flex-1">{trackLabel}</View>
      )}
      <IconButton
        icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
        accessibilityLabel="Search library"
        onPress={onSearch}
        iconSize={20}
      />
      <PlayButton
        variant="circle"
        tone="tonal"
        size={44}
        iconSize={22}
        isPlaying={isPlaying}
        disabled={!hasTrack || isLoading}
        onPress={onToggle}
        accessibilityLabel={isPlaying ? 'Pause playback' : 'Resume playback'}
      />
      <IconButton
        icon={{
          ios: 'forward.end.fill',
          android: 'skip_next',
          web: 'skip_next',
        }}
        accessibilityLabel="Next track"
        disabled={!hasTrack || !canSkipNext || isLoading}
        onPress={onNext}
        size={40}
        iconSize={22}
      />
      {hasTrack ? <PlaybackProgress durationSeconds={durationSeconds} /> : null}
    </View>
  );
}

export function MiniPlayer(props: MiniPlayerProps) {
  return (
    <View className="mb-1 h-16 overflow-hidden rounded-md3-xl bg-surface-container-high">
      <MiniPlayerContent {...props} />
    </View>
  );
}
