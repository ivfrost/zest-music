import { ICON_SIZES } from '@/hooks/materialPalette';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { imageSource } from '@/lib/http';
import { LIST_PRESS_DELAY_MS } from '@/lib/listVirtualization';
import { getPlaylistCoverPreset } from '@/lib/playlistCovers';
import { FILLED_SYMBOL_WEIGHT } from '@/lib/symbolWeights';
import { PRESS_SCALE_ROW } from '@/theme/motion';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { PressableScale } from './PressableScale';

/** Separator inset that lines up with row text (14 + 48 + 14). */
export const ROW_SEPARATOR_INSET = 76;

export const ROW_ARTWORK_SIZE = 48;
const HIGHLIGHT_ELEVATION = 4;

type RowIcon = ComponentProps<typeof SymbolView>['name'];

type RowProps = {
  title: string;
  subtitle?: string;
  accessibilityHint?: string;
  artworkUri?: string | null;
  icon: RowIcon;
  onPress: () => void;
  onLongPress?: () => void;
  iconColor: string;
  rippleColor: string;
  trailing?: ReactNode;
  showChevron?: boolean;
  onLayout?: ComponentProps<typeof PressableScale>['onLayout'];
  dense?: boolean;
  highlighted?: boolean;
  focused?: boolean;
  coverIcon?: string | null;
  coverColor?: string | null;
};

export function Row({
  title,
  subtitle,
  accessibilityHint,
  artworkUri,
  icon,
  onPress,
  onLongPress,
  iconColor,
  rippleColor,
  trailing,
  showChevron = false,
  onLayout,
  dense = false,
  highlighted = false,
  focused = false,
  coverIcon,
  coverColor,
}: RowProps) {
  const { colors, isDark } = useMaterialTheme();
  const reducedMotion = useReducedMotion();
  const highlightProgress = useSharedValue(highlighted ? 1 : 0);
  const coverPreset = getPlaylistCoverPreset(coverIcon, coverColor, isDark);

  useEffect(() => {
    const target = highlighted ? 1 : 0;
    if (reducedMotion) {
      highlightProgress.value = target;
      return;
    }
    highlightProgress.value = withTiming(target, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
    });
  }, [highlighted, reducedMotion, highlightProgress]);

  const highlightStyle = useAnimatedStyle(() => {
    const progress = highlightProgress.value;
    return {
      opacity: progress,
      borderRadius: interpolate(progress, [0, 1], [0, 24]),
      elevation: interpolate(progress, [0, 1], [0, HIGHLIGHT_ELEVATION]),
      shadowOpacity: interpolate(progress, [0, 1], [0, 0.2]),
    };
  });

  const artworkStyle = useAnimatedStyle(() => ({
    borderRadius: interpolate(highlightProgress.value, [0, 1], [8, 14]),
  }));

  // The highlight is a sibling of the pressable, which clips its ripple and
  // would clip the highlight's shadow too.
  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.highlightBackdrop,
          { backgroundColor: colors.secondaryContainer },
          highlightStyle,
        ]}
      />
      <PressableScale
        onLayout={onLayout}
        accessibilityRole="button"
        accessibilityLabel={[
          title,
          subtitle,
          highlighted ? 'now playing' : null,
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ selected: highlighted || undefined }}
        onPress={onPress}
        onLongPress={onLongPress}
        unstable_pressDelay={LIST_PRESS_DELAY_MS}
        android_ripple={{ color: rippleColor }}
        pressedScale={PRESS_SCALE_ROW}
        style={
          highlighted
            ? {
                borderRadius: 24,
                marginHorizontal: 4,
                marginVertical: 0.5,
                paddingHorizontal: 10,
                paddingVertical: 5.25,
                // Android orders siblings by elevation, so without this the
                // raised highlight can paint over the row's content.
                elevation: HIGHLIGHT_ELEVATION,
                shadowColor: 'transparent',
              }
            : undefined
        }
        className={`flex-row items-center gap-4 ${
          highlighted ? '' : `px-4 ${dense ? 'py-1.5' : 'py-2'}`
        } ${focused && !highlighted ? 'bg-surface-container-high' : ''}`}
      >
        <Animated.View
          style={[
            { width: ROW_ARTWORK_SIZE, height: ROW_ARTWORK_SIZE },
            coverPreset
              ? { backgroundColor: coverPreset.background }
              : undefined,
            artworkStyle,
          ]}
          className={`overflow-hidden ${coverPreset ? '' : 'bg-surface-variant'}`}
        >
          {coverPreset ? (
            <View className="h-full w-full items-center justify-center">
              <SymbolView
                name={coverPreset.icon}
                weight={
                  coverPreset.iconKey === 'star'
                    ? FILLED_SYMBOL_WEIGHT
                    : undefined
                }
                size={ICON_SIZES.large}
                tintColor={coverPreset.foreground}
              />
            </View>
          ) : artworkUri ? (
            <Image
              accessible={false}
              source={imageSource(artworkUri)}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <View className="h-full w-full items-center justify-center">
              <SymbolView
                name={icon}
                size={ICON_SIZES.large}
                tintColor={iconColor}
              />
            </View>
          )}
        </Animated.View>

        <View className="flex-1">
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            className={`text-body-large ${
              highlighted
                ? 'font-semibold text-on-secondary-container'
                : 'font-medium text-on-surface'
            }`}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              className={`mt-0.5 text-body-medium ${
                highlighted
                  ? 'text-on-secondary-container'
                  : 'text-on-surface-variant'
              }`}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {trailing}

        {showChevron ? (
          <SymbolView
            name={{
              ios: 'chevron.right',
              android: 'chevron_right',
              web: 'chevron_right',
            }}
            size={ICON_SIZES.small}
            tintColor={iconColor}
          />
        ) : null}
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  highlightBackdrop: {
    position: 'absolute',
    top: 0.5,
    right: 4,
    bottom: 0.5,
    left: 4,
    shadowColor: '#000000',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
