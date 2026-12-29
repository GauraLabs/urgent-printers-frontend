import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useFiltersDrawerState, useKeepListingScroll } from "@/features/products/listingHandoff";

// Both tasks queued by an unmount (scroll microtask, expiry timeout).
const settle = () => act(async () => { await vi.runAllTimersAsync(); });

beforeEach(() => {
  vi.useFakeTimers();
  window.scrollTo = vi.fn();
  Object.defineProperty(window, "scrollY", { value: 300, configurable: true });
});

afterEach(async () => {
  cleanup();
  await settle();
  vi.useRealTimers();
});

describe("listing remount handoff", () => {
  it("restores scroll when the same category remounts at once", async () => {
    renderHook(() => useKeepListingScroll("/products/wedding")).unmount();
    renderHook(() => useKeepListingScroll("/products/wedding"));
    await act(async () => {});
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 300, behavior: "instant" });
  });

  it("leaves scroll alone for another category or a later visit", async () => {
    renderHook(() => useKeepListingScroll("/products/wedding")).unmount();
    renderHook(() => useKeepListingScroll("/products/birthday")).unmount();
    await settle();
    renderHook(() => useKeepListingScroll("/products/birthday"));
    await settle();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("keeps the drawer open across a remount, but not after leaving", async () => {
    const first = renderHook(() => useFiltersDrawerState("/products/wedding"));
    act(() => first.result.current.setOpen(true));
    first.unmount();
    const second = renderHook(() => useFiltersDrawerState("/products/wedding"));
    await settle();
    expect(second.result.current.open).toBe(true);
    second.unmount();
    await settle();
    expect(renderHook(() => useFiltersDrawerState("/products/wedding")).result.current.open).toBe(false);
  });
});
