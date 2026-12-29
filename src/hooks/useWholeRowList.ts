import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

export const SEPARATOR_HEIGHT = 1;

export function useWholeRowList(hasHeader: boolean) {
  const [pageHeight, setPageHeight] = useState(0);
  const [cardTop, setCardTop] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const availableHeight = pageHeight - cardTop - (hasHeader ? headerHeight : 0);

  return {
    listMaxHeight: availableHeight > 0 ? availableHeight : undefined,
    onPageLayout: (event: LayoutChangeEvent) =>
      setPageHeight(event.nativeEvent.layout.height),
    onCardLayout: (event: LayoutChangeEvent) =>
      setCardTop(event.nativeEvent.layout.y),
    onHeaderLayout: (event: LayoutChangeEvent) =>
      setHeaderHeight(event.nativeEvent.layout.height),
    onRowLayout: (_event: LayoutChangeEvent) => {},
  };
}
