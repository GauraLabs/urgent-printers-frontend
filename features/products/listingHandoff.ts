"use client";

import { useCallback, useLayoutEffect } from "react";
import { create } from "zustand";

// A category page and its filtered URLs are different routes (next.config.ts), so the first
// filter change remounts the listing. These hooks carry over what one route would have kept.

let pendingScroll: { pathname: string; y: number } | null = null;

export function useKeepListingScroll(pathname: string): void {
  useLayoutEffect(() => {
    if (pendingScroll?.pathname === pathname) {
      const { y } = pendingScroll;
      // Next's router scrolls new segments to the top from an ancestor layout effect, after this one.
      queueMicrotask(() => window.scrollTo({ top: y, behavior: "instant" }));
    }
    pendingScroll = null;
    return () => {
      pendingScroll = { pathname, y: window.scrollY };
      // Only the replacement mounted in this same commit may use it, not a later visit.
      setTimeout(() => {
        pendingScroll = null;
      }, 0);
    };
  }, [pathname]);
}

const useDrawerStore = create<{ openFor: string | null }>(() => ({ openFor: null }));
let mountedDrawers = 0;
let drawerScrollTop = 0;

interface DrawerState {
  open: boolean;
  setOpen: (open: boolean) => void;
  bodyRef: (node: HTMLDivElement | null) => void;
  onBodyScroll: (event: { currentTarget: HTMLDivElement }) => void;
}

export function useFiltersDrawerState(pathname: string): DrawerState {
  const open = useDrawerStore((s) => s.openFor === pathname);

  useLayoutEffect(() => {
    mountedDrawers += 1;
    return () => {
      mountedDrawers -= 1;
      setTimeout(() => {
        if (mountedDrawers === 0) useDrawerStore.setState({ openFor: null });
      }, 0);
    };
  }, []);

  const setOpen = useCallback(
    (next: boolean) => {
      drawerScrollTop = 0;
      useDrawerStore.setState({ openFor: next ? pathname : null });
    },
    [pathname],
  );
  const bodyRef = useCallback((node: HTMLDivElement | null) => {
    const top = drawerScrollTop;
    // The dialog focuses its first field a frame after mounting, which scrolls back up.
    if (node && top > 0) requestAnimationFrame(() => requestAnimationFrame(() => (node.scrollTop = top)));
  }, []);
  const onBodyScroll = useCallback((event: { currentTarget: HTMLDivElement }) => {
    drawerScrollTop = event.currentTarget.scrollTop;
  }, []);

  return { open, setOpen, bodyRef, onBodyScroll };
}
