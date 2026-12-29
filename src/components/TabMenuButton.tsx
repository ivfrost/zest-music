import {
  Text as ComposeText,
  DropdownMenu,
  DropdownMenuItem,
  Host,
  RNHostView,
} from '@expo/ui/jetpack-compose';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { IconButton } from './IconButton';

const MENU_ICON = {
  ios: 'ellipsis',
  android: 'more_vert',
  web: 'more_vert',
} as const;

export function TabMenuButton() {
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);

  const openSettings = () => {
    setIsMenuExpanded(false);
    router.push('/(settings)/settings');
  };

  if (Platform.OS !== 'android') {
    return (
      <IconButton
        icon={MENU_ICON}
        accessibilityLabel="Open settings"
        onPress={openSettings}
      />
    );
  }

  return (
    <View style={{ width: 48, height: 48 }}>
      <Host matchContents>
        <DropdownMenu
          expanded={isMenuExpanded}
          onDismissRequest={() => setIsMenuExpanded(false)}
        >
          <DropdownMenu.Trigger>
            <RNHostView matchContents>
              <IconButton
                icon={MENU_ICON}
                accessibilityLabel="Open menu"
                onPress={() => setIsMenuExpanded(true)}
              />
            </RNHostView>
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            <DropdownMenuItem onClick={openSettings}>
              <DropdownMenuItem.Text>
                <ComposeText>Settings</ComposeText>
              </DropdownMenuItem.Text>
            </DropdownMenuItem>
          </DropdownMenu.Items>
        </DropdownMenu>
      </Host>
    </View>
  );
}
