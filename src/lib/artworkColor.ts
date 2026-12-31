import { contrastRatio, mixColors } from '@/lib/color';

function isLight(background: string): boolean {
  return (
    contrastRatio(background, '#000000') > contrastRatio(background, '#FFFFFF')
  );
}

/**
 * Summed alpha of the glow's layers. A tint on a light page reads far weaker
 * than light on a dark one, so it needs much more.
 */
export function glowOpacity(background: string): number {
  return isLight(background) ? 0.6 : 0.24;
}

export type ArtworkColorIO = {
  /** `#RRGGBB`, `''` for a cover with no usable color, null if not computed. */
  read: (artworkUri: string) => Promise<string | null>;
  write: (artworkUri: string, value: string) => Promise<void>;
  /** Null when the cover has no usable color. Rejects when it cannot be read. */
  extract: (artworkUri: string) => Promise<string | null>;
};

function normalizeHex(value: string | null): string | null {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
}

/** One color per cover, read from storage or extracted once. */
export function createArtworkColorCache(io: ArtworkColorIO) {
  const known = new Map<string, string | null>();
  const pending = new Map<string, Promise<string | null>>();

  async function load(artworkUri: string): Promise<string | null> {
    const stored = await io.read(artworkUri).catch(() => null);
    if (stored === '') return null;
    const cached = normalizeHex(stored);
    if (cached) return cached;

    let color: string | null;
    try {
      color = normalizeHex(await io.extract(artworkUri));
    } catch (error) {
      // Not stored: the file may be readable on a later start.
      console.warn('[ArtworkColor] Could not read cover', error);
      return null;
    }
    await io
      .write(artworkUri, color ?? '')
      .catch(error => console.warn('[ArtworkColor] Could not save', error));
    return color;
  }

  return {
    /** Undefined until resolved; null when the cover has no color. */
    peek: (artworkUri: string): string | null | undefined =>
      known.get(artworkUri),
    resolve(artworkUri: string): Promise<string | null> {
      const cached = known.get(artworkUri);
      if (cached !== undefined) return Promise.resolve(cached);

      let job = pending.get(artworkUri);
      if (!job) {
        job = load(artworkUri).then(color => {
          known.set(artworkUri, color);
          pending.delete(artworkUri);
          return color;
        });
        pending.set(artworkUri, job);
      }
      return job;
    },
  };
}

type GlowTheme = {
  background: string;
  onSurface: string;
  onSurfaceVariant: string;
  primary: string;
};

/**
 * Moves `color` toward white or black, whichever the page is nearer, until text
 * (4.5:1) and controls (3:1) stay readable over the glow.
 */
export function readableGlow(color: string, theme: GlowTheme): string {
  const toward = isLight(theme.background) ? '#FFFFFF' : '#000000';
  // Past its own edge a blurred shadow covers at most half of itself, so half
  // the summed alpha is the most that ever sits behind text.
  const behindText = glowOpacity(theme.background) / 2;

  for (let step = 0; step < 20; step += 1) {
    const candidate = mixColors(color, toward, step / 20);
    const under = mixColors(theme.background, candidate, behindText);
    if (
      contrastRatio(theme.onSurface, under) >= 4.5 &&
      contrastRatio(theme.onSurfaceVariant, under) >= 4.5 &&
      contrastRatio(theme.primary, under) >= 3
    ) {
      return candidate;
    }
  }
  return toward;
}
