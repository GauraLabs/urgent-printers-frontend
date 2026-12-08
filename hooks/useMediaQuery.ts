"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Live `matchMedia` result; false on the server and where matchMedia is unavailable. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (callback: () => void): (() => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener("change", callback);
      return () => mq.removeEventListener("change", callback);
    },
    [query]
  );
  const getSnapshot = useCallback(
    (): boolean => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(query).matches,
    [query]
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Below Tailwind's `lg`: where cart/checkout use the sticky bottom CTA bar. */
export const BELOW_LG_QUERY = "(max-width: 1023.98px)";
