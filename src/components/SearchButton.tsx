import { openSearch } from '@/lib/searchOverlay';
import { HeaderIconButton } from './HeaderIconButton';

const SEARCH_ICON = {
  ios: 'magnifyingglass',
  android: 'search',
  web: 'search',
} as const;

export function SearchButton() {
  return (
    <HeaderIconButton
      accessibilityLabel="Search library"
      icon={SEARCH_ICON}
      onPress={openSearch}
    />
  );
}
