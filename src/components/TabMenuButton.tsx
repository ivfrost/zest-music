import {
  Text as ComposeText,
  DropdownMenu,
  DropdownMenuItem,
  Host,
  RNHostView,
} from '@expo/ui/jetpack-compose';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useAudio } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { ActionSheet } from './ActionSheet';

const MENU_ICON = {
  ios: 'ellipsis',
  android: 'more_vert',
  web: 'more_vert',
} as const;

const LOCATE_LABEL = 'Locate playing song';
const SETTINGS_LABEL = 'Settings';

type TabMenuButtonProps = {
  onLocate?: (uri: string) => void;
};

export function TabMenuButton({ onLocate }: TabMenuButtonProps = {}) {
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const { colors, rippleColor } = useMaterialTheme();
  const { currentUri } = useAudio();
  const showLocate = Boolean(onLocate && currentUri);

  const openSettings = () => {
    setIsMenuExpanded(false);
    router.push('/(settings)/settings');
  };

  const openLocate = () => {
    setIsMenuExpanded(false);
    if (onLocate && currentUri) onLocate(currentUri);
  };

  if (Platform.OS !== 'android') {
    if (!showLocate) {
      return (
        <View className="h-12 w-12 overflow-hidden rounded-md3-full">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open settings"
            onPress={openSettings}
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
            className="h-full w-full items-center justify-center"
          >
            <SymbolView
              name={MENU_ICON}
              size={24}
              tintColor={colors.onSurface}
            />
          </Pressable>
        </View>
      );
    }

    const options = [LOCATE_LABEL, SETTINGS_LABEL];
    return (
      <>
        <View className="h-12 w-12 overflow-hidden rounded-md3-full">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open menu"
            onPress={() => setIsSheetOpen(true)}
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
            className="h-full w-full items-center justify-center"
          >
            <SymbolView
              name={MENU_ICON}
              size={24}
              tintColor={colors.onSurface}
            />
          </Pressable>
        </View>
        <ActionSheet
          visible={isSheetOpen}
          title="Menu"
          options={options}
          onSelect={index => {
            setIsSheetOpen(false);
            const selected = options[index];
            if (selected === LOCATE_LABEL) {
              if (onLocate && currentUri) onLocate(currentUri);
            } else if (selected === SETTINGS_LABEL) {
              router.push('/(settings)/settings');
            }
          }}
          onCancel={() => setIsSheetOpen(false)}
        />
      </>
    );
  }

  return (
    <View className="h-12 w-12 overflow-hidden rounded-md3-full">
      <Host matchContents>
        <DropdownMenu
          expanded={isMenuExpanded}
          onDismissRequest={() => setIsMenuExpanded(false)}
        >
          <DropdownMenu.Trigger>
            <RNHostView matchContents>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open menu"
                onPress={() => setIsMenuExpanded(true)}
                android_ripple={{ color: rippleColor, borderless: true }}
                className="h-12 w-12 items-center justify-center"
              >
                <SymbolView
                  name={MENU_ICON}
                  size={24}
                  tintColor={colors.onSurface}
                />
              </Pressable>
            </RNHostView>
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            {showLocate ? (
              <DropdownMenuItem onClick={openLocate}>
                <DropdownMenuItem.Text>
                  <ComposeText>{LOCATE_LABEL}</ComposeText>
                </DropdownMenuItem.Text>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={openSettings}>
              <DropdownMenuItem.Text>
                <ComposeText>{SETTINGS_LABEL}</ComposeText>
              </DropdownMenuItem.Text>
            </DropdownMenuItem>
          </DropdownMenu.Items>
        </DropdownMenu>
      </Host>
    </View>
  );
}
