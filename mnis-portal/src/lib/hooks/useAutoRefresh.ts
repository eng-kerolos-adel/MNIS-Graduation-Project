"use client";

import { useEffect } from "react";

/**
 * Periodically invokes `fn` while the browser tab is visible, and once immediately when the user
 * comes back to the tab, so data is fresh on return without background tabs loading the server.
 */
export function useAutoRefresh(fn: () => void | Promise<void>, intervalMs = 15_000) {
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fn();
    }, intervalMs);
    const onVisible = () => {
      if (!document.hidden) void fn();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fn, intervalMs]);
}
