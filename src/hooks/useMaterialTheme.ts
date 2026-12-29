import { withAlpha } from '@/lib/color';
import { Color } from 'expo-router';
import { vars } from 'nativewind';
import { useMemo } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { DARK_MATERIAL_COLORS, LIGHT_MATERIAL_COLORS } from './materialPalette';

const resolveDynamicColor = (color: unknown, fallback: string) =>
  typeof color === 'string' ? color : fallback;

export function useMaterialTheme() {
  const scheme = useColorScheme();
  const fallbackColors =
    scheme === 'dark' ? DARK_MATERIAL_COLORS : LIGHT_MATERIAL_COLORS;
  const colors =
    Platform.OS === 'android'
      ? {
          primary: resolveDynamicColor(
            Color.android.dynamic.primary,
            fallbackColors.primary,
          ),
          onPrimary: resolveDynamicColor(
            Color.android.dynamic.onPrimary,
            fallbackColors.onPrimary,
          ),
          primaryContainer: resolveDynamicColor(
            Color.android.dynamic.primaryContainer,
            fallbackColors.primaryContainer,
          ),
          onPrimaryContainer: resolveDynamicColor(
            Color.android.dynamic.onPrimaryContainer,
            fallbackColors.onPrimaryContainer,
          ),
          secondary: resolveDynamicColor(
            Color.android.dynamic.secondary,
            fallbackColors.secondary,
          ),
          onSecondary: resolveDynamicColor(
            Color.android.dynamic.onSecondary,
            fallbackColors.onSecondary,
          ),
          secondaryContainer: resolveDynamicColor(
            Color.android.dynamic.secondaryContainer,
            fallbackColors.secondaryContainer,
          ),
          onSecondaryContainer: resolveDynamicColor(
            Color.android.dynamic.onSecondaryContainer,
            fallbackColors.onSecondaryContainer,
          ),
          tertiary: resolveDynamicColor(
            Color.android.dynamic.tertiary,
            fallbackColors.tertiary,
          ),
          onTertiary: resolveDynamicColor(
            Color.android.dynamic.onTertiary,
            fallbackColors.onTertiary,
          ),
          tertiaryContainer: resolveDynamicColor(
            Color.android.dynamic.tertiaryContainer,
            fallbackColors.tertiaryContainer,
          ),
          onTertiaryContainer: resolveDynamicColor(
            Color.android.dynamic.onTertiaryContainer,
            fallbackColors.onTertiaryContainer,
          ),
          background: resolveDynamicColor(
            Color.android.dynamic.background,
            fallbackColors.background,
          ),
          onBackground: resolveDynamicColor(
            Color.android.dynamic.onBackground,
            fallbackColors.onBackground,
          ),
          surface: resolveDynamicColor(
            Color.android.dynamic.surface,
            fallbackColors.surface,
          ),
          onSurface: resolveDynamicColor(
            Color.android.dynamic.onSurface,
            fallbackColors.onSurface,
          ),
          surfaceVariant: resolveDynamicColor(
            Color.android.dynamic.surfaceVariant,
            fallbackColors.surfaceVariant,
          ),
          onSurfaceVariant: resolveDynamicColor(
            Color.android.dynamic.onSurfaceVariant,
            fallbackColors.onSurfaceVariant,
          ),
          surfaceContainerLowest: resolveDynamicColor(
            Color.android.dynamic.surfaceContainerLowest,
            fallbackColors.surfaceContainerLowest,
          ),
          surfaceContainerLow: resolveDynamicColor(
            Color.android.dynamic.surfaceContainerLow,
            fallbackColors.surfaceContainerLow,
          ),
          surfaceContainer: resolveDynamicColor(
            Color.android.dynamic.surfaceContainer,
            fallbackColors.surfaceContainer,
          ),
          surfaceContainerHigh: resolveDynamicColor(
            Color.android.dynamic.surfaceContainerHigh,
            fallbackColors.surfaceContainerHigh,
          ),
          surfaceContainerHighest: resolveDynamicColor(
            Color.android.dynamic.surfaceContainerHighest,
            fallbackColors.surfaceContainerHighest,
          ),
          inverseSurface: resolveDynamicColor(
            Color.android.dynamic.surfaceInverse,
            fallbackColors.inverseSurface,
          ),
          inverseOnSurface: resolveDynamicColor(
            Color.android.dynamic.onSurfaceInverse,
            fallbackColors.inverseOnSurface,
          ),
          inversePrimary: resolveDynamicColor(
            Color.android.dynamic.primaryInverse,
            fallbackColors.inversePrimary,
          ),
          error: resolveDynamicColor(
            Color.android.dynamic.error,
            fallbackColors.error,
          ),
          onError: resolveDynamicColor(
            Color.android.dynamic.onError,
            fallbackColors.onError,
          ),
          errorContainer: resolveDynamicColor(
            Color.android.dynamic.errorContainer,
            fallbackColors.errorContainer,
          ),
          onErrorContainer: resolveDynamicColor(
            Color.android.dynamic.onErrorContainer,
            fallbackColors.onErrorContainer,
          ),
          outline: resolveDynamicColor(
            Color.android.dynamic.outline,
            fallbackColors.outline,
          ),
          outlineVariant: resolveDynamicColor(
            Color.android.dynamic.outlineVariant,
            fallbackColors.outlineVariant,
          ),
        }
      : fallbackColors;

  const themeVars = useMemo(
    () =>
      vars({
        '--color-primary': colors.primary,
        '--color-on-primary': colors.onPrimary,
        '--color-primary-container': colors.primaryContainer,
        '--color-on-primary-container': colors.onPrimaryContainer,
        '--color-secondary': colors.secondary,
        '--color-on-secondary': colors.onSecondary,
        '--color-secondary-container': colors.secondaryContainer,
        '--color-on-secondary-container': colors.onSecondaryContainer,
        '--color-tertiary': colors.tertiary,
        '--color-on-tertiary': colors.onTertiary,
        '--color-tertiary-container': colors.tertiaryContainer,
        '--color-on-tertiary-container': colors.onTertiaryContainer,
        '--color-background': colors.background,
        '--color-on-background': colors.onBackground,
        '--color-surface': colors.surface,
        '--color-on-surface': colors.onSurface,
        '--color-surface-variant': colors.surfaceVariant,
        '--color-on-surface-variant': colors.onSurfaceVariant,
        '--color-surface-container-lowest': colors.surfaceContainerLowest,
        '--color-surface-container-low': colors.surfaceContainerLow,
        '--color-surface-container': colors.surfaceContainer,
        '--color-surface-container-high': colors.surfaceContainerHigh,
        '--color-surface-container-highest': colors.surfaceContainerHighest,
        '--color-inverse-surface': colors.inverseSurface,
        '--color-inverse-on-surface': colors.inverseOnSurface,
        '--color-inverse-primary': colors.inversePrimary,
        '--color-error': colors.error,
        '--color-on-error': colors.onError,
        '--color-error-container': colors.errorContainer,
        '--color-on-error-container': colors.onErrorContainer,
        '--color-outline': colors.outline,
        '--color-outline-variant': colors.outlineVariant,
      }),
    [
      colors.primary,
      colors.onPrimary,
      colors.primaryContainer,
      colors.onPrimaryContainer,
      colors.secondary,
      colors.onSecondary,
      colors.secondaryContainer,
      colors.onSecondaryContainer,
      colors.tertiary,
      colors.onTertiary,
      colors.tertiaryContainer,
      colors.onTertiaryContainer,
      colors.background,
      colors.onBackground,
      colors.surface,
      colors.onSurface,
      colors.surfaceVariant,
      colors.onSurfaceVariant,
      colors.surfaceContainerLowest,
      colors.surfaceContainerLow,
      colors.surfaceContainer,
      colors.surfaceContainerHigh,
      colors.surfaceContainerHighest,
      colors.inverseSurface,
      colors.inverseOnSurface,
      colors.inversePrimary,
      colors.error,
      colors.onError,
      colors.errorContainer,
      colors.onErrorContainer,
      colors.outline,
      colors.outlineVariant,
    ],
  );

  return {
    colors,
    isDark: scheme === 'dark',
    vars: themeVars,
    rippleColor: withAlpha(colors.onSurface, 0.2),
    dividerColor: colors.outlineVariant,
  };
}
