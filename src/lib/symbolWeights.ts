import { MaterialSymbols_400Regular_Filled } from '@expo-google-fonts/material-symbols/400Regular_Filled';
import type { SymbolViewProps } from 'expo-symbols';

/**
 * Loaded at app start. SymbolView loads only the font it mounts with, so a view
 * that later changes to the filled weight would draw a missing-glyph box.
 */
export const SYMBOL_FONTS = { MaterialSymbols_400Regular_Filled };

export const FILLED_SYMBOL_WEIGHT: NonNullable<SymbolViewProps['weight']> = {
  ios: 'regular',
  android: {
    name: 'MaterialSymbols_400Regular_Filled',
    font: MaterialSymbols_400Regular_Filled,
  },
};
