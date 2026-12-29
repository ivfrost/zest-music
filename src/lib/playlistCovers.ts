import type { SymbolViewProps } from 'expo-symbols';

export const PLAYLIST_COVER_ICONS = [
  {
    key: 'moon',
    label: 'Night',
    icon: { ios: 'moon.stars.fill', android: 'dark_mode', web: 'dark_mode' },
  },
  {
    key: 'heart',
    label: 'Love',
    icon: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  },
  {
    key: 'star',
    label: 'Favorites',
    icon: { ios: 'star.fill', android: 'star', web: 'star' },
  },
  {
    key: 'workout',
    label: 'Workout',
    icon: {
      ios: 'dumbbell.fill',
      android: 'fitness_center',
      web: 'fitness_center',
    },
  },
  {
    key: 'drive',
    label: 'Road trip',
    icon: {
      ios: 'car.fill',
      android: 'directions_car',
      web: 'directions_car',
    },
  },
  {
    key: 'party',
    label: 'Party',
    icon: {
      ios: 'party.popper.fill',
      android: 'celebration',
      web: 'celebration',
    },
  },
  {
    key: 'chill',
    label: 'Chill',
    icon: { ios: 'leaf.fill', android: 'spa', web: 'spa' },
  },
  {
    key: 'sleep',
    label: 'Sleep',
    icon: { ios: 'bed.double.fill', android: 'bedtime', web: 'bedtime' },
  },
  {
    key: 'coffee',
    label: 'Coffee',
    icon: {
      ios: 'cup.and.saucer.fill',
      android: 'local_cafe',
      web: 'local_cafe',
    },
  },
  {
    key: 'study',
    label: 'Study',
    icon: { ios: 'book.fill', android: 'menu_book', web: 'menu_book' },
  },
  {
    key: 'gaming',
    label: 'Gaming',
    icon: {
      ios: 'gamecontroller.fill',
      android: 'sports_esports',
      web: 'sports_esports',
    },
  },
  {
    key: 'cooking',
    label: 'Cooking',
    icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  },
] as const satisfies readonly {
  key: string;
  label: string;
  icon: SymbolViewProps['name'];
}[];

export const PLAYLIST_COVER_COLORS = [
  {
    key: 'midnight',
    label: 'Midnight',
    background: '#A9C1FF',
    foreground: '#10285C',
  },
  {
    key: 'forest',
    label: 'Forest',
    background: '#A6DFBE',
    foreground: '#0E3B25',
  },
  { key: 'plum', label: 'Plum', background: '#D9BDF5', foreground: '#3B1D5A' },
  {
    key: 'terracotta',
    label: 'Terracotta',
    background: '#F4B79B',
    foreground: '#5A2513',
  },
  {
    key: 'ochre',
    label: 'Ochre',
    background: '#EFD28B',
    foreground: '#4F3706',
  },
  { key: 'teal', label: 'Teal', background: '#9ADDDD', foreground: '#0B3B3E' },
  { key: 'rose', label: 'Rose', background: '#F2B4C4', foreground: '#5A1529' },
  {
    key: 'slate',
    label: 'Slate',
    background: '#C6D0DD',
    foreground: '#242F3D',
  },
] as const;

export type PlaylistCoverIconKey = (typeof PLAYLIST_COVER_ICONS)[number]['key'];
export type PlaylistCoverColorKey =
  (typeof PLAYLIST_COVER_COLORS)[number]['key'];

export const DEFAULT_PLAYLIST_COVER = {
  icon: 'moon',
  color: 'midnight',
} as const satisfies {
  icon: PlaylistCoverIconKey;
  color: PlaylistCoverColorKey;
};

export const FAVORITES_PLAYLIST_COVER = {
  icon: 'star',
  color: 'ochre',
} as const satisfies {
  icon: PlaylistCoverIconKey;
  color: PlaylistCoverColorKey;
};

export type PlaylistCoverPreset = {
  iconKey: PlaylistCoverIconKey;
  colorKey: PlaylistCoverColorKey;
  label: string;
  colorLabel: string;
  icon: SymbolViewProps['name'];
  background: string;
  foreground: string;
};

export function isPlaylistCoverIconKey(
  value: string | null | undefined,
): value is PlaylistCoverIconKey {
  return PLAYLIST_COVER_ICONS.some(cover => cover.key === value);
}

export function isPlaylistCoverColorKey(
  value: string | null | undefined,
): value is PlaylistCoverColorKey {
  return PLAYLIST_COVER_COLORS.some(cover => cover.key === value);
}

export function getPlaylistCoverPreset(
  iconKey: string | null | undefined,
  colorKey: string | null | undefined,
): PlaylistCoverPreset | null {
  if (!isPlaylistCoverIconKey(iconKey) || !isPlaylistCoverColorKey(colorKey)) {
    return null;
  }
  const icon = PLAYLIST_COVER_ICONS.find(cover => cover.key === iconKey);
  const color = PLAYLIST_COVER_COLORS.find(cover => cover.key === colorKey);
  if (!icon || !color) return null;
  return {
    iconKey,
    colorKey,
    label: icon.label,
    colorLabel: color.label,
    icon: icon.icon,
    background: color.background,
    foreground: color.foreground,
  };
}
