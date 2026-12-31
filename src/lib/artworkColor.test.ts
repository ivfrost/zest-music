import {
  DARK_MATERIAL_COLORS,
  LIGHT_MATERIAL_COLORS,
} from '@/hooks/materialPalette';
import {
  createArtworkColorCache,
  glowOpacity,
  readableGlow,
} from '@/lib/artworkColor';
import { describe, expect, it, vi } from 'vitest';

function cacheOver(
  stored: Record<string, string>,
  extract: (uri: string) => Promise<string | null> = async () => '#336699',
) {
  const io = {
    read: vi.fn(async (uri: string) => stored[uri] ?? null),
    write: vi.fn(async (uri: string, value: string) => {
      stored[uri] = value;
    }),
    extract: vi.fn(extract),
  };
  return { io, stored, cache: createArtworkColorCache(io) };
}

describe('artwork color cache', () => {
  it('extracts once, stores #RRGGBB and reuses it', async () => {
    const { cache, io, stored } = cacheOver({}, async () => '#a1b2c3');

    expect(cache.peek('one')).toBeUndefined();
    expect(await cache.resolve('one')).toBe('#A1B2C3');
    expect(await cache.resolve('one')).toBe('#A1B2C3');

    expect(cache.peek('one')).toBe('#A1B2C3');
    expect(stored).toEqual({ one: '#A1B2C3' });
    expect(io.extract).toHaveBeenCalledTimes(1);
  });

  it('uses a stored color without extracting', async () => {
    const { cache, io } = cacheOver({ one: '#102030' });

    expect(await cache.resolve('one')).toBe('#102030');
    expect(io.extract).not.toHaveBeenCalled();
  });

  it('remembers that a cover has no usable color', async () => {
    const first = cacheOver({}, async () => null);
    expect(await first.cache.resolve('grey')).toBeNull();
    expect(first.stored).toEqual({ grey: '' });

    // A later app start reads the answer instead of decoding again.
    const second = cacheOver(first.stored);
    expect(await second.cache.resolve('grey')).toBeNull();
    expect(second.cache.peek('grey')).toBeNull();
    expect(second.io.extract).not.toHaveBeenCalled();
  });

  it('does not persist a failed decode, nor retry it this session', async () => {
    const { cache, io } = cacheOver({}, async () => {
      throw new Error('unreadable');
    });

    expect(await cache.resolve('broken')).toBeNull();
    expect(await cache.resolve('broken')).toBeNull();

    expect(io.write).not.toHaveBeenCalled();
    expect(io.extract).toHaveBeenCalledTimes(1);
  });

  it('shares one extraction between concurrent requests', async () => {
    const { cache, io } = cacheOver({});

    await Promise.all([cache.resolve('one'), cache.resolve('one')]);

    expect(io.extract).toHaveBeenCalledTimes(1);
  });

  it('keeps a late result on its own cover', async () => {
    let finishSlow: (color: string) => void = () => {};
    const { cache, stored } = cacheOver({}, uri =>
      uri === 'slow'
        ? new Promise<string>(resolve => {
            finishSlow = resolve;
          })
        : Promise.resolve('#00FF00'),
    );

    const slow = cache.resolve('slow');
    await cache.resolve('fast');
    await vi.waitFor(() => expect(cache.peek('slow')).toBeUndefined());
    finishSlow('#FF0000');
    await slow;

    expect(cache.peek('fast')).toBe('#00FF00');
    expect(stored).toEqual({ fast: '#00FF00', slow: '#FF0000' });
  });

  it('still returns the color when it cannot be stored', async () => {
    const { cache, io } = cacheOver({});
    io.write.mockRejectedValueOnce(new Error('disk full'));

    expect(await cache.resolve('one')).toBe('#336699');
  });
});

function channels(hex: string): number[] {
  return [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
}

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map(value => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Contrast of `text` on the page at the glow's strongest point outside the
 * artwork: a blurred shadow covers at most half of itself past its own edge.
 */
function contrastOverGlow(text: string, glow: string, background: string) {
  const under = channels(glow);
  const alpha = glowOpacity(background) / 2;
  // Rounded, as the screen composites in 8 bits.
  const mixed = channels(background).map((value, i) =>
    Math.round(value + (under[i] - value) * alpha),
  );
  const [light, dark] = [luminance(channels(text)), luminance(mixed)].sort(
    (a, b) => b - a,
  );
  return (light + 0.05) / (dark + 0.05);
}

describe('readable glow', () => {
  const themes = { light: LIGHT_MATERIAL_COLORS, dark: DARK_MATERIAL_COLORS };
  const extremes = [
    '#000000',
    '#FFFFFF',
    '#FF0000',
    '#00FF00',
    '#0000FF',
    '#FFFF00',
    '#102040',
  ];

  for (const [name, theme] of Object.entries(themes)) {
    it(`keeps text and controls readable in the ${name} theme`, () => {
      for (const color of [...extremes, theme.primary]) {
        const glow = readableGlow(color, theme);
        const on = (text: string) =>
          contrastOverGlow(text, glow, theme.background);
        expect(on(theme.onSurface), color).toBeGreaterThanOrEqual(4.5);
        expect(on(theme.onSurfaceVariant), color).toBeGreaterThanOrEqual(4.5);
        expect(on(theme.primary), color).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it('draws much stronger on a light page, where a tint reads faintly', () => {
    expect(
      glowOpacity(LIGHT_MATERIAL_COLORS.background),
    ).toBeGreaterThanOrEqual(2 * glowOpacity(DARK_MATERIAL_COLORS.background));
  });

  it('keeps a saturated color as it is on a light page', () => {
    expect(readableGlow('#E06810', LIGHT_MATERIAL_COLORS)).toBe('#E06810');
    expect(readableGlow('#2838A8', LIGHT_MATERIAL_COLORS)).toBe('#2838A8');
  });

  it('leaves an already readable color alone', () => {
    expect(readableGlow('#202050', DARK_MATERIAL_COLORS)).toBe('#202050');
  });

  it('keeps the hue when it has to lighten a color', () => {
    const [r, g, b] = channels(readableGlow('#102040', LIGHT_MATERIAL_COLORS));
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
  });

  it('reads theme colors that carry an alpha channel', () => {
    const withAlpha = {
      background: `${LIGHT_MATERIAL_COLORS.background}FF`,
      onSurface: `${LIGHT_MATERIAL_COLORS.onSurface}FF`,
      onSurfaceVariant: `${LIGHT_MATERIAL_COLORS.onSurfaceVariant}FF`,
      primary: `${LIGHT_MATERIAL_COLORS.primary}FF`,
    };
    expect(readableGlow('#102040', withAlpha)).toBe(
      readableGlow('#102040', LIGHT_MATERIAL_COLORS),
    );
  });
});
