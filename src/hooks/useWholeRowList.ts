import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  DENSE_ROW_HEIGHT,
  LIBRARY_SEPARATOR_HEIGHT,
} from '@/lib/listVirtualization';

// Fallback only; the first row reports its real height.
const ROW_HEIGHT = DENSE_ROW_HEIGHT;
export const SEPARATOR_HEIGHT = LIBRARY_SEPARATOR_HEIGHT;
// Absorbs rounding so a row that nearly fits still fills the card instead of
// leaving an empty strip under it. The overflow hides under the bottom strip
// and inside the row's lower padding.
const FILL_SLACK = 4;

export function useWholeRowList(hasHeader: boolean) {
  const [pageHeight, setPageHeight] = useState(0);
  const [cardTop, setCardTop] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [rowHeight, setRowHeight] = useState(0);

  const measuredRowHeight = rowHeight || ROW_HEIGHT;
  const rowPitch = measuredRowHeight + SEPARATOR_HEIGHT;
  const rowSlot = Math.round(measuredRowHeight) + SEPARATOR_HEIGHT;
  const availableHeight = pageHeight - cardTop - (hasHeader ? headerHeight : 0);
  const listRows = Math.floor(
    (availableHeight + SEPARATOR_HEIGHT + FILL_SLACK) / rowSlot,
  );
  // Whole pitches fill the card; the card's bottom strip hides the separator
  // at the edge. Cap at the available height so the card never grows past it.
  const listMaxHeight =
    listRows > 0 ? Math.min(listRows * rowSlot, availableHeight) : undefined;

  return {
    listMaxHeight,
    rowPitch,
    onPageLayout: (event: LayoutChangeEvent) =>
      setPageHeight(event.nativeEvent.layout.height),
    onCardLayout: (event: LayoutChangeEvent) =>
      setCardTop(event.nativeEvent.layout.y),
    onHeaderLayout: (event: LayoutChangeEvent) =>
      setHeaderHeight(event.nativeEvent.layout.height),
    onRowLayout: (event: LayoutChangeEvent) =>
      setRowHeight(event.nativeEvent.layout.height),
  };
}
