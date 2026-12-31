import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import {
  Text as ComposeText,
  DropdownMenu,
  DropdownMenuItem,
  Host,
  RNHostView,
} from '@expo/ui/jetpack-compose';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Platform, Text, View, type ViewStyle } from 'react-native';
import { ActionSheet } from './ActionSheet';
import { PressableScale } from './PressableScale';

type FilterDropdownProps = {
  label: string;
  options: readonly string[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  accessibilityLabel: string;
  /** Replaces the label with a compact 48dp icon trigger. */
  icon?: SymbolViewProps['name'];
  iconColor?: string;
  itemChevron?: boolean;
  disabled?: boolean;
};

const CHEVRON = {
  ios: 'chevron.down',
  android: 'arrow_drop_down',
  web: 'arrow_drop_down',
} as const;

const CHECK_ICON = {
  ios: 'checkmark',
  android: 'check',
  web: 'check',
} as const;

export const FILTER_ICON = {
  ios: 'line.3.horizontal.decrease',
  android: 'filter_list',
  web: 'filter_list',
} as const;

export const SORT_ICON = {
  ios: 'arrow.up.arrow.down',
  android: 'sort_by_alpha',
  web: 'sort_by_alpha',
} as const;

/** Flat trigger that folds a small set of choices into one menu. */
export function FilterDropdown({
  label,
  options,
  selectedIndex,
  onSelect,
  accessibilityLabel,
  icon,
  iconColor,
  itemChevron,
  disabled = false,
}: FilterDropdownProps) {
  const { colors, rippleColor } = useMaterialTheme();
  const [isExpanded, setIsExpanded] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  // 48dp to touch, drawn flat, so the extra is not seen. The margins give
  // the space back.
  const triggerStyle: ViewStyle = icon
    ? {
        width: 48,
        height: 48,
        margin: -4,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }
    : {
        height: 48,
        marginVertical: -4,
        borderRadius: 24,
        paddingHorizontal: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        overflow: 'hidden',
      };

  const content = icon ? (
    <SymbolView
      name={icon}
      size={24}
      tintColor={iconColor ?? colors.onSurfaceVariant}
    />
  ) : (
    <>
      <Text
        numberOfLines={1}
        className="text-label-large font-semibold text-on-surface"
      >
        {label}
      </Text>
      <SymbolView
        name={CHEVRON}
        size={18}
        tintColor={colors.onSurfaceVariant}
      />
    </>
  );

  if (disabled) {
    return (
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: true }}
        style={[triggerStyle, { opacity: 0.38 }]}
      >
        {content}
      </View>
    );
  }

  if (Platform.OS !== 'android') {
    return (
      <>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={() => setIsSheetOpen(true)}
          style={triggerStyle}
          hitSlop={4}
          android_ripple={{ color: rippleColor }}
        >
          {content}
        </PressableScale>
        <ActionSheet
          visible={isSheetOpen}
          title={accessibilityLabel}
          options={options}
          selectedIndex={selectedIndex}
          itemChevron={itemChevron}
          onSelect={index => {
            setIsSheetOpen(false);
            onSelect(index);
          }}
          onCancel={() => setIsSheetOpen(false)}
        />
      </>
    );
  }

  return (
    <View
      style={{
        height: 48,
        marginVertical: -4,
        width: icon ? 48 : undefined,
        marginHorizontal: icon ? -4 : 0,
      }}
    >
      <Host matchContents>
        <DropdownMenu
          expanded={isExpanded}
          onDismissRequest={() => setIsExpanded(false)}
        >
          <DropdownMenu.Trigger>
            <RNHostView matchContents>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                onPress={() => setIsExpanded(true)}
                style={[triggerStyle, { margin: 0, marginVertical: 0 }]}
                android_ripple={{ color: rippleColor }}
              >
                {content}
              </PressableScale>
            </RNHostView>
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            {options.map((option, index) => (
              <DropdownMenuItem
                key={option}
                onClick={() => {
                  setIsExpanded(false);
                  if (index !== selectedIndex) onSelect(index);
                }}
              >
                <DropdownMenuItem.Text>
                  <ComposeText>{option}</ComposeText>
                </DropdownMenuItem.Text>
                {index === selectedIndex ? (
                  <DropdownMenuItem.TrailingIcon>
                    <RNHostView matchContents>
                      <SymbolView
                        name={CHECK_ICON}
                        size={20}
                        tintColor={colors.primary}
                      />
                    </RNHostView>
                  </DropdownMenuItem.TrailingIcon>
                ) : itemChevron ? (
                  <DropdownMenuItem.TrailingIcon>
                    <RNHostView matchContents>
                      <SymbolView
                        name={{
                          ios: 'chevron.right',
                          android: 'chevron_right',
                          web: 'chevron_right',
                        }}
                        size={20}
                        tintColor={colors.onSurfaceVariant}
                      />
                    </RNHostView>
                  </DropdownMenuItem.TrailingIcon>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenu.Items>
        </DropdownMenu>
      </Host>
    </View>
  );
}
