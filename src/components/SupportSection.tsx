import RowSeparator from '@/components/RowSeparator';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { SUPPORT_LINKS } from '@/lib/supportLinks';
import * as Linking from 'expo-linking';
import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

export function SupportSection() {
  const { colors, rippleColor, dividerColor } = useMaterialTheme();

  return (
    <View className="overflow-hidden rounded-md3-xl bg-surface-container">
      <View className="p-4">
        <Text className="text-body-medium text-on-surface-variant">
          I enjoy working on Zest. I tried other music players, then built this
          one from the frictions they left me with and the ideas they gave me,
          with respect for the person using it.
        </Text>
        <Text className="mt-2 text-body-medium text-on-surface-variant">
          I also brought it in line with modern Android, with Material 3
          Expressive in light and dark.
        </Text>
        <Text className="mt-2 text-body-medium text-on-surface-variant">
          I’m a hobbyist programmer. I built the first working version, then
          used AI heavily to grow it. I test features on emulators and a real
          phone, and I care about the details because I use Zest myself.
        </Text>
        <Text className="mt-2 text-body-large text-on-surface">
          If you enjoy it and find it useful, consider donating in the way you
          prefer.
        </Text>
      </View>
      <RowSeparator dividerColor={dividerColor} />
      {SUPPORT_LINKS.map(({ id, title, description, url }, index) => (
        <View key={id}>
          {index > 0 ? <RowSeparator dividerColor={dividerColor} /> : null}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={
              url ? `Support on ${title}` : `${title}, link not added yet`
            }
            disabled={!url}
            onPress={() => {
              if (!url) return;
              Linking.openURL(url).catch(error =>
                console.warn('[Support] Could not open link', error),
              );
            }}
            android_ripple={{ color: rippleColor, foreground: true }}
            style={({ pressed }) => ({
              opacity: !url ? 0.4 : pressed ? 0.7 : 1,
            })}
            className="min-h-[72px] flex-row items-center gap-4 px-4 py-2"
          >
            <View className="flex-1">
              <Text className="text-body-large text-on-surface">{title}</Text>
              <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                {url ? description : 'Link not added yet'}
              </Text>
            </View>
            <SymbolView
              name={{
                ios: 'arrow.up.right.square',
                android: 'open_in_new',
                web: 'open_in_new',
              }}
              size={ICON_SIZES.medium}
              tintColor={colors.onSurfaceVariant}
            />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
