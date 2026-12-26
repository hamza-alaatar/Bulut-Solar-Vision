import { useCallback, useSyncExternalStore } from 'react';

/**
 * Below this width the cards stand under or beside the 3D view, not on top of it.
 * The same number is in the style sheets: `max-width: 1199px`.
 */
export const NARROW_BELOW = 1200;
export const NARROW = `(max-width: ${NARROW_BELOW - 1}px)`;
/** Phones and tablets: the finger is the main pointer. */
export const TOUCH = '(pointer: coarse)';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
