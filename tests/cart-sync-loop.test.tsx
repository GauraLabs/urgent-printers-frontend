import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import { mapCartItem } from "@/lib/api/cart";
import { cartItemOnSale } from "./fixtures/mrp-contract";
import type { CartItem } from "@/types";

const api = vi.hoisted(() => ({ getCart: vi.fn(), syncCart: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/api", () => api);
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/cart/rateResolver", () => ({ loadLineRates: vi.fn(), fetchProductOnce: vi.fn().mockResolvedValue({ status: "gone" }) }));
vi.mock("@/features/cart/couponRevalidation", () => ({
  cartSignature: () => "sig",
  couponCheckWaitMs: () => 0,
  revalidateAppliedCoupon: vi.fn().mockResolvedValue("done"),
}));

import { CartSyncProvider } from "@/features/cart/CartSyncProvider";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";

const line = (): CartItem => mapCartItem(cartItemOnSale);
const withQty = (l: CartItem, quantity: number): CartItem => ({ ...l, config: { ...l.config, quantity } });
const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function mount() {
  return render(<CartSyncProvider><div /></CartSyncProvider>);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  useCartStore.setState({ items: [], appliedCoupon: null, pendingRemovals: [] });
  useAuthStore.setState({ isAuthenticated: true, token: "tok", _isHydrated: true });
  api.getCart.mockResolvedValue([]);
  api.syncCart.mockImplementation(async (items: CartItem[]) => items.map((i) => ({ ...i })));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("cart sync does not loop", () => {
  it("an idle empty cart syncs once after hydrate/login and then never again", async () => {
    mount();
    await flush(60_000);
    expect(api.syncCart).toHaveBeenCalledTimes(1);
  });

  it("an idle non-empty cart (server empty) syncs once and then never again", async () => {
    useCartStore.setState({ items: [line()] });
    mount();
    await flush(60_000);
    expect(api.syncCart).toHaveBeenCalledTimes(1);
  });

  it("an idle non-empty cart that is also on the server (merge) syncs once and then never again", async () => {
    useCartStore.setState({ items: [line()] });
    api.getCart.mockResolvedValue([line()]);
    mount();
    await flush(60_000);
    expect(api.syncCart).toHaveBeenCalledTimes(1);
  });

  it("restoring a cart from the server syncs at most once", async () => {
    api.getCart.mockResolvedValue([line()]);
    mount();
    await flush(60_000);
    expect(api.syncCart.mock.calls.length).toBeLessThanOrEqual(1);
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("each real edit syncs once after the debounce, and nothing more", async () => {
    useCartStore.setState({ items: [line()] });
    mount();
    await flush(10_000);
    expect(api.syncCart).toHaveBeenCalledTimes(1);
    act(() => useCartStore.setState({ items: [withQty(line(), 200)] }));
    await flush(400);
    expect(api.syncCart).toHaveBeenCalledTimes(1);
    await flush(200);
    expect(api.syncCart).toHaveBeenCalledTimes(2);
    expect(api.syncCart.mock.calls[1][0][0].config.quantity).toBe(200);
    act(() => useCartStore.setState({ items: [withQty(line(), 300)] }));
    await flush(60_000);
    expect(api.syncCart).toHaveBeenCalledTimes(3);
  });

  it("a rapid burst of edits is one sync", async () => {
    useCartStore.setState({ items: [line()] });
    mount();
    await flush(10_000);
    for (const q of [110, 120, 130]) {
      act(() => useCartStore.setState({ items: [withQty(line(), q)] }));
      await flush(100);
    }
    await flush(60_000);
    expect(api.syncCart).toHaveBeenCalledTimes(2);
  });

  it("a server quantity correction is applied and toasted once, then settles with at most one follow-up sync", async () => {
    useCartStore.setState({ items: [line()] });
    api.getCart.mockResolvedValue([]);
    const corrected = { ...line(), config: { ...line().config, quantity: 50, minQuantity: 50 }, quantityCorrected: true, originalQuantity: 100 } as CartItem;
    api.syncCart.mockResolvedValueOnce([corrected]);
    mount();
    await flush(60_000);
    expect(useCartStore.getState().items[0].config.quantity).toBe(50);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(api.syncCart.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("a server that keeps reporting the same correction cannot make it loop", async () => {
    useCartStore.setState({ items: [line()] });
    api.syncCart.mockImplementation(async (items: CartItem[]) =>
      items.map((i) => ({ ...i, quantityCorrected: true, originalQuantity: 100 }) as CartItem)
    );
    mount();
    await flush(60_000);
    expect(api.syncCart.mock.calls.length).toBeLessThanOrEqual(2);
    expect(toast.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it("server fields that never equal the local ones (null vs undefined, NaN) settle", async () => {
    useCartStore.setState({ items: [line()] });
    api.syncCart.mockImplementation(async (items: CartItem[]) =>
      items.map((i) => ({ ...i, mrpPerUnit: null, totalPrice: NaN, config: { ...i.config, unitLabel: null, minQuantity: null } }) as unknown as CartItem)
    );
    mount();
    await flush(60_000);
    expect(api.syncCart.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("a failed sync does not retry in a loop", async () => {
    useCartStore.setState({ items: [line()] });
    api.syncCart.mockRejectedValue(new Error("offline"));
    mount();
    await flush(60_000);
    expect(api.syncCart.mock.calls.length).toBeLessThanOrEqual(2);
    // A later real edit still goes out.
    api.syncCart.mockImplementation(async (items: CartItem[]) => items);
    const before = api.syncCart.mock.calls.length;
    act(() => useCartStore.setState({ items: [withQty(line(), 250)] }));
    await flush(1000);
    expect(api.syncCart.mock.calls.length).toBe(before + 1);
  });

  it("a guest never syncs", async () => {
    useAuthStore.setState({ isAuthenticated: false, token: null });
    useCartStore.setState({ items: [line()] });
    mount();
    await flush(60_000);
    expect(api.syncCart).not.toHaveBeenCalled();
  });

  it("leaving the page inside the debounce still flushes the last edit", async () => {
    useCartStore.setState({ items: [line()] });
    mount();
    await flush(10_000);
    act(() => useCartStore.setState({ items: [withQty(line(), 400)] }));
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await flush(100);
    expect(api.syncCart).toHaveBeenCalledTimes(2);
    expect(api.syncCart.mock.calls[1][2]).toMatchObject({ keepalive: true });
    await flush(60_000);
    expect(api.syncCart).toHaveBeenCalledTimes(2);
  });
});

describe("cart store updates that change nothing keep the same state", () => {
  it("applyQuantityCorrections with nothing to correct leaves items untouched", () => {
    useCartStore.setState({ items: [line()] });
    const before = useCartStore.getState().items;
    expect(useCartStore.getState().applyQuantityCorrections([])).toEqual([]);
    expect(useCartStore.getState().items).toBe(before);
    const stale = { ...line(), quantityCorrected: true, originalQuantity: 999 } as CartItem;
    useCartStore.getState().applyQuantityCorrections([stale]);
    expect(useCartStore.getState().items).toBe(before);
  });

  it("applyServerLines with NaN or null fields settles after one application", () => {
    useCartStore.setState({ items: [line()] });
    const server = { ...line(), totalPrice: NaN, mrpPerUnit: null } as unknown as CartItem;
    useCartStore.getState().applyServerLines([server]);
    const after = useCartStore.getState().items;
    useCartStore.getState().applyServerLines([server]);
    expect(useCartStore.getState().items).toBe(after);
  });

  it("applyResolvedRates that changes nothing keeps the same state", () => {
    const l = line();
    const rates = { rateTiers: [{ quantity: 1, pricePerUnit: 9 }], optionMultiplier: 1, minQuantity: 1, maxQuantity: null };
    useCartStore.setState({ items: [l] });
    useCartStore.getState().applyResolvedRates(l.cartItemId, rates);
    const after = useCartStore.getState().items;
    useCartStore.getState().applyResolvedRates(l.cartItemId, rates);
    expect(useCartStore.getState().items).toBe(after);
    useCartStore.getState().applyResolvedRates("no-such-line", rates);
    expect(useCartStore.getState().items).toBe(after);
  });
});
