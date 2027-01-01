/**
 * Applies an alpha channel to a #RRGGBB or #RRGGBBAA color and returns
 * #RRGGBBAA. Used where React Native props need a concrete ColorValue instead
 * of a NativeWind CSS variable (e.g. ripple and divider colors).
 */
export function withAlpha(color: string, alpha: number): string {
  const rgb = color.slice(0, 7);
  const alphaHex = Math.round(Math.min(Math.max(alpha, 0), 1) * 255)
    .toString(16)
    .padStart(2, '0');

  return `${rgb}${alphaHex}`;
}

/** Red, green and blue of a #RRGGBB or #RRGGBBAA color. */
function channels(color: string): number[] {
  return [1, 3, 5].map(start =>
    Number.parseInt(color.slice(start, start + 2), 16),
  );
}

/** `from` moved by `amount` (0 to 1) toward `to`, as #RRGGBB. */
export function mixColors(from: string, to: string, amount: number): string {
  const target = channels(to);
  return `#${channels(from)
    .map((value, index) =>
      Math.round(value + (target[index] - value) * amount)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

function luminance(color: string): number {
  const [red, green, blue] = channels(color).map(value => {
    const scaled = value / 255;
    return scaled <= 0.04045
      ? scaled / 12.92
      : ((scaled + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast between two opaque colors, from 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  );
  return (light + 0.05) / (dark + 0.05);
}
