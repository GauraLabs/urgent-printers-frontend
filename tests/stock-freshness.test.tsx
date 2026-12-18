import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { mapCartItem } from "@/lib/api/cart";
import { cartItemOnSale } from "./fixtures/mrp-contract";
import type { Product } from "@/types";

const api = vi.hoisted(() => ({ getCart: vi.fn() }));
const lookup = vi.hoisted(() => ({ fetchProductOnce: vi.fn() }));
vi.mock("@/lib/api", () => api);
vi.mock("@/features/cart/rateResolver", () => lookup);

import { useCartStore } from "@/features/cart/store";
import { reconcileProductStock } from "@/features/cart/stock";
import { refreshCartStock, probeMissingStock, resetStockRefreshForTests } from "@/features/cart/stockRefresh";
import { useWishlistStore } from "@/features/wishlist/store";
import SavedItemsPage from "@/app/account/saved/page";

const line = () => mapCartItem(cartItemOnSale);
const ok = (inStock: boolean) => ({ status: "ok", product: { inStock } as Product });

beforeEach(() => {
  vi.clearAllMocks();
  resetStockRefreshForTests();
  useCartStore.setState({ items: [line()], stockByProduct: {} });
});

describe("stale stock self-heals", () => {
  it("removing the last line of a product (or clearing the cart) drops its stock entry", () => {
    const l = line();
    useCartStore.setState({ items: [l], stockByProduct: { [l.product.id]: { inStock: false, available: 0 }, other: { inStock: true, available: 3 } } });
    useCartStore.getState().removeItem(l.cartItemId);
    expect(useCartStore.getState().stockByProduct).toEqual({ other: { inStock: true, available: 3 } });
    useCartStore.getState().clearCart();
    expect(useCartStore.getState().stockByProduct).toEqual({});
  });

  it("keeps the entry while another line of the same product remains", () => {
    const l = line();
    const second = { ...l, cartItemId: "second" };
    useCartStore.setState({ items: [l, second], stockByProduct: { [l.product.id]: { inStock: true, available: 5 } } });
    useCartStore.getState().removeItem("second");
    expect(useCartStore.getState().stockByProduct[l.product.id]).toBeDefined();
  });

  it("a guest refresh flips a stale out-of-stock entry back after a restock", async () => {
    const l = line();
    useCartStore.setState({ stockByProduct: { [l.product.id]: { inStock: false, available: 0 } } });
    lookup.fetchProductOnce.mockResolvedValue(ok(true));
    await refreshCartStock(null, { force: true });
    expect(useCartStore.getState().stockByProduct[l.product.id]).toEqual({ inStock: true, available: null });
  });

  it("a signed-in refresh re-reads the server flags (stale insufficient count clears)", async () => {
    const l = line();
    useCartStore.setState({ stockByProduct: { [l.product.id]: { inStock: true, available: 10 } } });
    api.getCart.mockResolvedValue([mapCartItem({ ...cartItemOnSale, inStock: true, insufficientStock: false, available: 500 })]);
    await refreshCartStock("tok", { force: true });
    expect(useCartStore.getState().stockByProduct[l.product.id]).toEqual({ inStock: true, available: 500 });
  });

  it("refreshes are throttled unless forced; a failed refresh keeps the flags", async () => {
    const l = line();
    useCartStore.setState({ stockByProduct: { [l.product.id]: { inStock: true, available: 10 } } });
    api.getCart.mockRejectedValue(new Error("offline"));
    await refreshCartStock("tok");
    await refreshCartStock("tok");
    expect(api.getCart).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().stockByProduct[l.product.id]).toEqual({ inStock: true, available: 10 });
  });

  it("probeMissingStock never overwrites a server-provided entry", async () => {
    const l = line();
    useCartStore.setState({ stockByProduct: { [l.product.id]: { inStock: true, available: 7 } } });
    probeMissingStock();
    expect(lookup.fetchProductOnce).not.toHaveBeenCalled();
  });

  it("PDP reconcile: only a disagreement replaces the entry", () => {
    expect(reconcileProductStock({ inStock: false, available: 0 }, true)).toEqual({ inStock: true, available: null });
    expect(reconcileProductStock({ inStock: true, available: 4 }, true)).toBeNull();
    expect(reconcileProductStock({ inStock: true, available: 4 }, false)).toEqual({ inStock: false, available: null });
    expect(reconcileProductStock(undefined, true)).toEqual({ inStock: true, available: null });
  });
});

describe("saved items page lookups", () => {
  const saved = (n: number, prefix = "p") =>
    Array.from({ length: n }, (_, i) => ({ productId: `${prefix}${i}`, productSlug: `${prefix}${i}-slug`, productName: `Item ${prefix}${i}`, productImage: "", addedAt: "2026-01-01T00:00:00Z" }));

  it("looks up at most 4 products at a time and labels only out-of-stock ones", async () => {
    let active = 0;
    let peak = 0;
    lookup.fetchProductOnce.mockImplementation(async (slug: string) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return ok(slug !== "p1-slug");
    });
    useWishlistStore.setState({ items: saved(10) });
    render(<SavedItemsPage />);
    await waitFor(() => expect(lookup.fetchProductOnce).toHaveBeenCalledTimes(10));
    await waitFor(() => expect(screen.getAllByText("Out of stock")).toHaveLength(1));
    expect(peak).toBeLessThanOrEqual(4);
  });

  it("labels reset when the list changes", async () => {
    lookup.fetchProductOnce.mockImplementation(async (slug: string) => ok(slug !== "a0-slug"));
    useWishlistStore.setState({ items: saved(2, "a") });
    render(<SavedItemsPage />);
    await waitFor(() => expect(screen.getAllByText("Out of stock")).toHaveLength(1));
    lookup.fetchProductOnce.mockImplementation(async () => ok(true));
    act(() => useWishlistStore.setState({ items: saved(2, "b") }));
    await waitFor(() => expect(screen.queryByText("Out of stock")).toBeNull());
  });
});
