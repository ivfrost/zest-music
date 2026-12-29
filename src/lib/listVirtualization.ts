import { Platform } from 'react-native';

/**
 * Shared windowing for the long library lists. Keep four viewports of rows
 * mounted on each side and render up to twenty per frame, so even the fastest
 * fling never reaches an unrendered edge while still staying below
 * FlatList's 21-viewport default. Pair with `fixedItemLayout` so the scrollbar
 * does not jump as rows are measured.
 */
export const LIBRARY_LIST_PROPS = {
  initialNumToRender: 14,
  maxToRenderPerBatch: 20,
  updateCellsBatchingPeriod: 16,
  windowSize: 9,
  removeClippedSubviews: Platform.OS === 'android',
} as const;

/** Dense Row height: 48dp artwork with py-1.5 around it. */
export const DENSE_ROW_HEIGHT = 58.5;
/** Same footprint with or without a subtitle; the artwork defines the height. */
export const DENSE_ROW_SINGLE_LINE_HEIGHT = 58.5;
export const LIBRARY_SEPARATOR_HEIGHT = 1;

/**
 * Locks each FlatList cell to a known pitch. Without this, VirtualizedList
 * grows the tail spacer as rows are measured, so the scrollbar resizes and
 * jumps while scrolling a long list.
 */
export function fixedItemLayout(itemLength: number) {
  return (_data: unknown, index: number) => ({
    length: itemLength,
    offset: itemLength * index,
    index,
  });
}
