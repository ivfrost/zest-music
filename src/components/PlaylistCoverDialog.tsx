import { updatePlaylistCover } from '@/db/library';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { type PlaylistSummary, useLibraryDatabase } from '@/hooks/usePlaylists';
import {
  DEFAULT_PLAYLIST_COVER,
  PLAYLIST_COVER_COLORS,
  PLAYLIST_COVER_ICONS,
  type PlaylistCoverColorKey,
  type PlaylistCoverIconKey,
  isPlaylistCoverColorKey,
  isPlaylistCoverIconKey,
} from '@/lib/playlistCovers';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CenteredDialog } from './CenteredDialog';
import { PlaylistCover } from './PlaylistCover';
import { PressableScale } from './PressableScale';

type PlaylistCoverDialogProps = {
  visible: boolean;
  playlist: PlaylistSummary | null;
  onClose: () => void;
  onResult: (message: string) => void;
};

const COLOR_ROWS = [
  PLAYLIST_COVER_COLORS.slice(0, 4),
  PLAYLIST_COVER_COLORS.slice(4),
];

export function PlaylistCoverDialog({
  visible,
  playlist,
  onClose,
  onResult,
}: PlaylistCoverDialogProps) {
  const db = useLibraryDatabase();
  const { colors, rippleColor } = useMaterialTheme();
  const [iconKey, setIconKey] = useState<PlaylistCoverIconKey>(
    DEFAULT_PLAYLIST_COVER.icon,
  );
  const [colorKey, setColorKey] = useState<PlaylistCoverColorKey>(
    DEFAULT_PLAYLIST_COVER.color,
  );
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;

    const storedIcon = playlist?.coverIcon;
    const storedColor = playlist?.coverColor;
    setIconKey(
      isPlaylistCoverIconKey(storedIcon)
        ? storedIcon
        : DEFAULT_PLAYLIST_COVER.icon,
    );
    setColorKey(
      isPlaylistCoverColorKey(storedColor)
        ? storedColor
        : DEFAULT_PLAYLIST_COVER.color,
    );
    setIsBusy(false);
    setError(null);
  }, [visible, playlist]);

  const save = async (cover: { icon: string; color: string } | null) => {
    if (!playlist || isBusy) return;

    setIsBusy(true);
    try {
      await updatePlaylistCover(db, playlist.id, cover);
      onResult(cover ? 'Cover updated' : 'Cover reset');
      onClose();
    } catch (cause) {
      console.warn('[Playlists] Could not update cover', cause);
      setError('Could not update the cover');
      setIsBusy(false);
    }
  };

  const activeIcon = PLAYLIST_COVER_ICONS.find(item => item.key === iconKey);
  const activeColor = PLAYLIST_COVER_COLORS.find(item => item.key === colorKey);

  return (
    <CenteredDialog visible={visible} title="Playlist cover" onClose={onClose}>
      <View style={{ paddingHorizontal: 24, paddingBottom: 24 }}>
        <View
          className="flex-row items-center"
          style={{ marginBottom: 20, columnGap: 16 }}
        >
          <PlaylistCover iconKey={iconKey} colorKey={colorKey} size={88} />
          <View className="flex-1">
            <Text
              numberOfLines={2}
              className="text-title-medium font-medium text-on-surface"
            >
              {playlist?.title ?? ''}
            </Text>
            <Text className="mt-1 text-body-medium text-on-surface-variant">
              {activeIcon?.label} · {activeColor?.label}
            </Text>
          </View>
        </View>

        <Text
          className="text-label-large font-medium text-on-surface-variant"
          style={{ marginBottom: 8 }}
        >
          Icon
        </Text>
        <View
          className="flex-row flex-wrap"
          style={{ marginBottom: 20, rowGap: 8, columnGap: 8 }}
        >
          {PLAYLIST_COVER_ICONS.map(item => {
            const selected = item.key === iconKey;
            return (
              <PressableScale
                key={item.key}
                accessibilityRole="radio"
                accessibilityLabel={item.label}
                accessibilityState={{ checked: selected }}
                disabled={isBusy}
                hitSlop={2}
                onPress={() => setIconKey(item.key)}
                android_ripple={{ color: rippleColor, borderless: true }}
                className="items-center justify-center rounded-md3-full"
                style={{
                  width: 44,
                  height: 44,
                  backgroundColor: selected
                    ? colors.primaryContainer
                    : colors.surfaceContainerHigh,
                }}
              >
                <SymbolView
                  name={item.icon}
                  size={22}
                  tintColor={
                    selected
                      ? colors.onPrimaryContainer
                      : colors.onSurfaceVariant
                  }
                />
              </PressableScale>
            );
          })}
        </View>

        <Text
          className="text-label-large font-medium text-on-surface-variant"
          style={{ marginBottom: 8 }}
        >
          Background
        </Text>
        <View style={{ marginBottom: 20, rowGap: 10 }}>
          {COLOR_ROWS.map(row => (
            <View
              key={row[0].key}
              className="flex-row"
              style={{ columnGap: 12 }}
            >
              {row.map(color => {
                const selected = color.key === colorKey;
                return (
                  <PressableScale
                    key={color.key}
                    accessibilityRole="radio"
                    accessibilityLabel={color.label}
                    accessibilityState={{ checked: selected }}
                    disabled={isBusy}
                    hitSlop={2}
                    onPress={() => setColorKey(color.key)}
                    android_ripple={{ color: rippleColor, borderless: true }}
                    className="items-center justify-center rounded-md3-full"
                    style={{
                      width: 44,
                      height: 44,
                      backgroundColor: color.background,
                      borderWidth: selected ? 2 : 0,
                      borderColor: colors.primary,
                    }}
                  >
                    {selected ? (
                      <SymbolView
                        name={{
                          ios: 'checkmark',
                          android: 'check',
                          web: 'check',
                        }}
                        size={20}
                        tintColor={color.foreground}
                      />
                    ) : null}
                  </PressableScale>
                );
              })}
            </View>
          ))}
        </View>

        {error ? (
          <Text
            className="text-body-medium text-error"
            style={{ marginBottom: 8 }}
          >
            {error}
          </Text>
        ) : null}

        <View className="flex-row items-center" style={{ columnGap: 8 }}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Use automatic cover"
            disabled={isBusy}
            hitSlop={{ top: 3, bottom: 3 }}
            onPress={() => void save(null)}
            android_ripple={{ color: rippleColor, borderless: true }}
            className="min-h-12 items-center justify-center rounded-md3-full px-3"
          >
            <Text className="text-label-large font-semibold text-primary">
              Automatic
            </Text>
          </PressableScale>
          <View className="flex-1" />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            hitSlop={{ top: 3, bottom: 3 }}
            onPress={onClose}
            android_ripple={{ color: rippleColor, borderless: true }}
            className="min-h-12 items-center justify-center rounded-md3-full px-3"
          >
            <Text className="text-label-large font-semibold text-primary">
              Cancel
            </Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Save cover"
            disabled={isBusy}
            accessibilityState={{ disabled: isBusy }}
            hitSlop={{ top: 3, bottom: 3 }}
            onPress={() => void save({ icon: iconKey, color: colorKey })}
            android_ripple={{ color: rippleColor }}
            className="min-h-12 items-center justify-center overflow-hidden rounded-md3-full bg-primary px-5"
            style={{ opacity: isBusy ? 0.38 : 1 }}
          >
            <Text className="text-label-large font-semibold text-on-primary">
              Save
            </Text>
          </PressableScale>
        </View>
      </View>
    </CenteredDialog>
  );
}
