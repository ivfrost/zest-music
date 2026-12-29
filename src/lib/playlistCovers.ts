import type { SymbolViewProps } from 'expo-symbols';

export const PLAYLIST_COVER_ICONS = [
  {
    key: 'happy',
    label: 'Happy',
    icon: { ios: 'sun.max.fill', android: 'wb_sunny', web: 'wb_sunny' },
  },
  {
    key: 'excited',
    label: 'Energetic',
    icon: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  },
  {
    key: 'calm',
    label: 'Calm',
    icon: { ios: 'water.waves', android: 'waves', web: 'waves' },
  },
  {
    key: 'dreamy',
    label: 'Dreamy',
    icon: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  },
  {
    key: 'sad',
    label: 'Sad',
    icon: { ios: 'cloud.rain.fill', android: 'rainy', web: 'rainy' },
  },
  {
    key: 'frustrated',
    label: 'Angry',
    icon: {
      ios: 'flame.fill',
      android: 'local_fire_department',
      web: 'local_fire_department',
    },
  },
  {
    key: 'moon',
    label: 'Night',
    icon: { ios: 'moon.stars.fill', android: 'dark_mode', web: 'dark_mode' },
  },
  {
    key: 'sleep',
    label: 'Sleep',
    icon: { ios: 'bed.double.fill', android: 'bed', web: 'bed' },
  },
  {
    key: 'chill',
    label: 'Chill',
    icon: { ios: 'leaf.fill', android: 'spa', web: 'spa' },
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
    key: 'party',
    label: 'Party',
    icon: {
      ios: 'party.popper.fill',
      android: 'celebration',
      web: 'celebration',
    },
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
    key: 'cooking',
    label: 'Cooking',
    icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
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
] as const satisfies readonly {
  key: string;
  label: string;
  icon: SymbolViewProps['name'];
}[];

export type PlaylistCoverPalette = {
  background: string;
  foreground: string;
};

export const PLAYLIST_COVER_COLORS = [
  {
    key: 'crimson',
    label: 'Crimson',
    light: { background: '#F2B8B5', foreground: '#601410' },
    dark: { background: '#7A1E1E', foreground: '#FFDAD6' },
  },
  {
    key: 'terracotta',
    label: 'Terracotta',
    light: { background: '#F4B79B', foreground: '#5A2513' },
    dark: { background: '#7A3B22', foreground: '#FFDCCB' },
  },
  {
    key: 'ochre',
    label: 'Ochre',
    light: { background: '#EFD28B', foreground: '#4F3706' },
    dark: { background: '#5C4500', foreground: '#FFE08A' },
  },
  {
    key: 'moss',
    label: 'Moss',
    light: { background: '#CFE3A3', foreground: '#2F3D0C' },
    dark: { background: '#3F4E16', foreground: '#DCEEB0' },
  },
  {
    key: 'forest',
    label: 'Forest',
    light: { background: '#A6DFBE', foreground: '#0E3B25' },
    dark: { background: '#1E5135', foreground: '#B8F1CC' },
  },
  {
    key: 'teal',
    label: 'Teal',
    light: { background: '#9ADDDD', foreground: '#0B3B3E' },
    dark: { background: '#0E4A4D', foreground: '#A6F1F0' },
  },
  {
    key: 'sky',
    label: 'Sky',
    light: { background: '#A7D8F5', foreground: '#0C354F' },
    dark: { background: '#124B6B', foreground: '#C2E7FF' },
  },
  {
    key: 'midnight',
    label: 'Midnight',
    light: { background: '#A9C1FF', foreground: '#10285C' },
    dark: { background: '#243C78', foreground: '#D8E2FF' },
  },
  {
    key: 'plum',
    label: 'Plum',
    light: { background: '#D9BDF5', foreground: '#3B1D5A' },
    dark: { background: '#4D2A6B', foreground: '#EFDBFF' },
  },
  {
    key: 'orchid',
    label: 'Orchid',
    light: { background: '#E8B7E3', foreground: '#4A1A46' },
    dark: { background: '#5C2360', foreground: '#FFD7F8' },
  },
  {
    key: 'rose',
    label: 'Rose',
    light: { background: '#F2B4C4', foreground: '#5A1529' },
    dark: { background: '#6E2942', foreground: '#FFD9E2' },
  },
  {
    key: 'slate',
    label: 'Slate',
    light: { background: '#C6D0DD', foreground: '#242F3D' },
    dark: { background: '#394452', foreground: '#DCE4EF' },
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

export function getPlaylistCoverColor(
  colorKey: string | null | undefined,
  isDark = false,
): PlaylistCoverPalette | null {
  if (!isPlaylistCoverColorKey(colorKey)) return null;
  const color = PLAYLIST_COVER_COLORS.find(cover => cover.key === colorKey);
  if (!color) return null;
  return isDark ? color.dark : color.light;
}

export function getPlaylistCoverPreset(
  iconKey: string | null | undefined,
  colorKey: string | null | undefined,
  isDark = false,
): PlaylistCoverPreset | null {
  if (!isPlaylistCoverIconKey(iconKey) || !isPlaylistCoverColorKey(colorKey)) {
    return null;
  }
  const icon = PLAYLIST_COVER_ICONS.find(cover => cover.key === iconKey);
  const color = PLAYLIST_COVER_COLORS.find(cover => cover.key === colorKey);
  if (!icon || !color) return null;
  const palette = isDark ? color.dark : color.light;
  return {
    iconKey,
    colorKey,
    label: icon.label,
    colorLabel: color.label,
    icon: icon.icon,
    background: palette.background,
    foreground: palette.foreground,
  };
}
