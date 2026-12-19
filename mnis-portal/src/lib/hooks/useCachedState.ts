"use client";

import { useCallback, useState, type Dispatch, type SetStateAction } from "react";

/**
 * Per-tab memory of the last data each screen loaded (stale-while-revalidate).
 * Coming back to a screen shows its previous data instantly while the screen's normal
 * load refreshes it in the background, instead of an empty page and a spinner.
 * Cleared on sign-out so nothing leaks between staff sessions in the same tab.
 */
const pageCache = new Map<string, unknown>();

export function clearPageCache() {
  pageCache.clear();
}

/** Same contract as `useState`, but the value survives navigation under `key`. */
export function useCachedState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>, boolean] {
  const [state, setState] = useState<T>(() => (pageCache.has(key) ? (pageCache.get(key) as T) : initial));
  const set = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      setState((prev) => {
        const value = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        pageCache.set(key, value);
        return value;
      });
    },
    [key]
  );
  // Third element: true when the value came from the cache (useful to skip a full-page spinner).
  return [state, set, pageCache.has(key)];
}
