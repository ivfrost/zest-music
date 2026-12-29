import { MaterialSymbols_400Regular_Filled } from '@expo-google-fonts/material-symbols/400Regular_Filled';
import type { SymbolViewProps } from 'expo-symbols';

export const FILLED_SYMBOL_WEIGHT: NonNullable<SymbolViewProps['weight']> = {
  ios: 'regular',
  android: {
    name: 'MaterialSymbols_400Regular_Filled',
    font: MaterialSymbols_400Regular_Filled,
  },
};
