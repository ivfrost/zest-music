import {
  DENSE_ROW_HEIGHT,
  LIBRARY_SEPARATOR_HEIGHT,
} from '@/lib/listVirtualization';
import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

export const SEPARATOR_HEIGHT = LIBRARY_SEPARATOR_HEIGHT;
const ROW_PITCH = DENSE_ROW_HEIGHT + LIBRARY_SEPARATOR_HEIGHT;

export function useWholeRowList(hasHeader: boolean) {
  const [pageHeight, setPageHeight] = useState(0);
  const [cardTop, setCardTop] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const availableHeight = pageHeight - cardTop - (hasHeader ? headerHeight : 0);

  return {
    listMaxHeight: availableHeight > 0 ? availableHeight : undefined,
    rowPitch: ROW_PITCH,
    onPageLayout: (event: LayoutChangeEvent) =>
      setPageHeight(event.nativeEvent.layout.height),
    onCardLayout: (event: LayoutChangeEvent) =>
      setCardTop(event.nativeEvent.layout.y),
    onHeaderLayout: (event: LayoutChangeEvent) =>
      setHeaderHeight(event.nativeEvent.layout.height),
    onRowLayout: (_event: LayoutChangeEvent) => {},
  };
}
