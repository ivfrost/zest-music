import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { type LicenseSection, licenseSections } from '@/lib/licenseBlocks';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LICENSE from '../../../../LICENSE';
import NOTICES from '../../../../THIRD_PARTY_NOTICES.md';

// The app's own license first, then everything it ships with.
const SECTIONS = licenseSections(
  `### Zest Music (GPL-3.0-or-later)\n\`\`\`\n${LICENSE}\n\`\`\`\n${NOTICES}`,
);

function Row({ section }: { section: LicenseSection }) {
  const { colors, rippleColor } = useMaterialTheme();
  const [open, setOpen] = useState(false);

  if (section.header) {
    return (
      <View className="mt-4 mb-2 px-1">
        <Text
          accessibilityRole="header"
          className="text-title-small font-semibold text-primary"
        >
          {section.title}
        </Text>
        {section.body ? (
          <Text
            selectable
            className="mt-1 text-body-small text-on-surface-variant"
          >
            {section.body}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View className="mb-0.5 overflow-hidden rounded-md3-xs bg-surface-container">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        android_ripple={{ color: rippleColor, foreground: true }}
        className="min-h-14 flex-row items-center gap-4 px-4 py-2"
      >
        <Text
          numberOfLines={open ? undefined : 1}
          className="flex-1 text-body-large text-on-surface"
        >
          {section.title}
        </Text>
        <SymbolView
          name={{
            ios: open ? 'chevron.up' : 'chevron.down',
            android: open ? 'expand_less' : 'expand_more',
            web: open ? 'expand_less' : 'expand_more',
          }}
          size={20}
          tintColor={colors.onSurfaceVariant}
        />
      </Pressable>
      {open ? (
        <Text
          selectable
          className="px-4 pb-4 text-body-small text-on-surface-variant"
        >
          {section.body}
        </Text>
      ) : null}
    </View>
  );
}

export default function LicensesScreen() {
  const { vars: themeVars } = useMaterialTheme();

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <FlatList
          data={SECTIONS}
          keyExtractor={section => section.id}
          contentContainerClassName="px-4 py-4 pb-10"
          renderItem={({ item }) => <Row section={item} />}
        />
      </SafeAreaView>
    </View>
  );
}
