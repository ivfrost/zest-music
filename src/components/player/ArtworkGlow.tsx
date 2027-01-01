import { useArtworkGlow } from '@/hooks/useArtworkGlow';
import type { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { glowOpacity } from '@/lib/artworkColor';
import { withAlpha } from '@/lib/color';
import { radius } from '@/theme';
import { useRef } from 'react';
import Animated from 'react-native-reanimated';

const TRANSITION_MS = 600;
/**
 * Faint shadows with doubling blur and no spread. One blur, or any spread,
 * ends in an edge the eye picks out; stacked, the tails thin out gradually.
 */
const BLURS = [24, 48, 96, 192];
function haloShadow(color: string, opacity: number): string {
  // The layers never add up to more than the alpha the contrast check assumes.
  const layer = withAlpha(color, opacity / BLURS.length);
  return BLURS.map(blur => `0px 0px ${blur}px 0px ${layer}`).join(', ');
}

/** A halo in the cover's color, drawn behind the artwork square. */
export function ArtworkGlow({
  artworkUri,
  isShown,
  colors,
}: {
  artworkUri: string | null;
  isShown: boolean;
  colors: ReturnType<typeof useMaterialTheme>['colors'];
}) {
  const color = useArtworkGlow(artworkUri, isShown, colors);
  /** Kept while there is no glow, so it fades out in its own color. */
  const lastColor = useRef(colors.primary);
  if (color) lastColor.current = color;

  return (
    // Always mounted: mounting a layer per color, with entering and exiting
    // animations, crashed Fabric ("child already has a parent") on fast skips.
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        borderRadius: radius.lg,
        opacity: color ? 1 : 0,
        boxShadow: haloShadow(
          lastColor.current,
          glowOpacity(colors.background),
        ),
        transitionProperty: ['boxShadow', 'opacity'],
        transitionDuration: TRANSITION_MS,
      }}
    />
  );
}
