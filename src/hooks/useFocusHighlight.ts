import { useCallback, useEffect, useRef, useState } from 'react';

const HIGHLIGHT_MS = 1200;

export function useFocusHighlight() {
  const [highlightedUri, setHighlightedUri] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const highlight = useCallback((uri: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setHighlightedUri(uri);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setHighlightedUri(null);
    }, HIGHLIGHT_MS);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return { highlightedUri, highlight };
}
