import RowSeparator from '@/components/RowSeparator';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { SUPPORT_LINKS, type SupportLink } from '@/lib/supportLinks';
import * as Linking from 'expo-linking';
import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';
import { Fragment } from 'react/jsx-runtime';

export function SupportSection() {
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const links = SUPPORT_LINKS.filter(
    (link): link is SupportLink & { url: string } => link.url !== null,
  );

  return (
    <View className="overflow-hidden rounded-md3-xl bg-surface-container">
      <View className="p-4">
        <Text className="text-body-medium text-on-surface-variant">
          I enjoy working on Zest. I tried other music players, then built this
          one from the frictions they left me with and the ideas they gave me,
          with respect for the person using it.
        </Text>
        <Text className="mt-2 text-body-medium text-on-surface-variant">
          I’m a hobbyist developer: I built the first working version, then grew
          it with heavy use of AI. I test it on a real phone and use it myself.
        </Text>
        <Text className="mt-2 text-body-large text-on-surface">
          If you enjoy it and find it useful, consider donating in the way you
          prefer.
        </Text>
      </View>

      {links.map(({ id, title, description, url }) => (
        <View key={id}>
          <RowSeparator dividerColor={dividerColor} />
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Support on ${title}. ${description}`}
            onPress={() => {
              Linking.openURL(url).catch(error =>
                console.warn('[Support] Could not open link', error),
              );
            }}
            android_ripple={{ color: rippleColor, foreground: true }}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            className="min-h-[72px] flex-row items-center gap-4 px-4 py-2"
          >
            <View className="flex-1">
              <Text className="text-body-large text-on-surface">{title}</Text>
              <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                {description}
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
