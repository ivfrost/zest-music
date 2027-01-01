import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { licenseBlocks } from '@/lib/licenseBlocks';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LICENSE from '../../../../LICENSE';
import NOTICES from '../../../../THIRD_PARTY_NOTICES.md';

// Third-party notices first, then the app's own license in full.
const BLOCKS = licenseBlocks(
  `${NOTICES}\n\n# Zest Music license\n\n${LICENSE}`,
);

export default function LicensesScreen() {
  const { vars: themeVars } = useMaterialTheme();

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <FlatList
          data={BLOCKS}
          keyExtractor={block => block.id}
          contentContainerClassName="px-4 py-4 pb-10"
          renderItem={({ item }) =>
            item.heading ? (
              <Text
                accessibilityRole="header"
                className="mt-4 mb-2 text-title-small font-semibold text-primary"
              >
                {item.text}
              </Text>
            ) : (
              <Text
                selectable
                className="mb-2 text-body-medium text-on-surface-variant"
              >
                {item.text}
              </Text>
            )
          }
        />
      </SafeAreaView>
    </View>
  );
}
