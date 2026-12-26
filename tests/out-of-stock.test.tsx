import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { mapCard, mapDetail, mapSearchDoc } from "@/lib/api/products";
import { mapCartItem } from "@/lib/api/cart";
import { ApiError } from "@/lib/api/client";
import { getStockError } from "@/lib/api/stockErrors";
import { computeLineStock, lineStockMessage } from "@/features/cart/stock";
import { useCartStore } from "@/features/cart/store";
import { buildProductJsonLd } from "@/lib/structured-data";
import { ProductCard } from "@/features/products/ProductCard";
import { toCardProduct } from "@/features/products/cardProduct";
import { StickyAddToCart } from "@/features/products/StickyAddToCart";
import { cardLegacy, detailOnSale, searchDocLegacy, cartItemOnSale } from "./fixtures/mrp-contract";
import type { CartItem, ListingOffer } from "@/types";

const line = (extra: Record<string, unknown> = {}, quantity = 100): CartItem =>
  mapCartItem({ ...cartItemOnSale, quantity, ...extra });

describe("in_stock mapping", () => {
  it("card, detail and search doc map in_stock; absent means in stock", () => {
    expect(mapCard({ ...cardLegacy, in_stock: false }).inStock).toBe(false);
    expect(mapCard(cardLegacy).inStock).toBe(true);
    expect(mapDetail({ ...detailOnSale, in_stock: false }).inStock).toBe(false);
    expect(mapSearchDoc({ ...searchDocLegacy, in_stock: false }, new Map()).inStock).toBe(false);
    expect(mapSearchDoc(searchDocLegacy, new Map()).inStock).toBe(true);
  });
  it("cart snapshot maps camelCase stock flags; legacy lines carry none", () => {
    expect(line({ inStock: true, insufficientStock: true, available: 40 }).stock).toEqual({ inStock: true, available: 40 });
    expect(line({ inStock: false, insufficientStock: false, available: 0 }).stock).toEqual({ inStock: false, available: 0 });
    expect(line().stock).toBeUndefined();
  });
  it("card trimming keeps inStock", () => {
    expect(toCardProduct(mapCard({ ...cardLegacy, in_stock: false })).inStock).toBe(false);
  });
});

describe("JSON-LD availability", () => {
  const offer: ListingOffer = { quantity: 50, price: 300, salePrice: null, saleStartsAt: null, saleEndsAt: null, inStock: true, query: "" };
  const base = { name: "n", description: "d", images: [], slug: "s", categorySlug: "c", unitLabel: "pcs", reviewCount: 0, averageRating: 0, listingOffer: offer };
  it("flips to OutOfStock from product in_stock even when the offer says in stock", () => {
    expect(buildProductJsonLd({ ...base, inStock: false }, "https://x.test").offers).toMatchObject({ availability: "https://schema.org/OutOfStock" });
    expect(buildProductJsonLd({ ...base, inStock: true }, "https://x.test").offers).toMatchObject({ availability: "https://schema.org/InStock" });
    expect(buildProductJsonLd(base, "https://x.test").offers).toMatchObject({ availability: "https://schema.org/InStock" });
  });
});

describe("getStockError", () => {
  const err = (code: string, body: Record<string, unknown>) => new ApiError("server", 422, code, { error: code, ...body });
  it("parses an out-of-stock 422", () => {
    const e = getStockError(err("product_out_of_stock", { productId: 7, product_name: "Cards", available: 0 }));
    expect(e).toMatchObject({ productId: "7", available: 0, outOfStock: true });
    expect(e?.message).toContain("out of stock");
  });
  it("parses insufficient stock and treats 0 left as out of stock", () => {
    const some = getStockError(err("insufficient_stock", { product_id: 7, product_name: "Cards", available: 30 }));
    expect(some).toMatchObject({ outOfStock: false, available: 30 });
    expect(some?.message).toBe("Only 30 left of Cards. Please reduce your quantity.");
    expect(getStockError(err("insufficient_stock", { productId: 7, product_name: "Cards", available: 0 }))?.outOfStock).toBe(true);
  });
  it("ignores other errors", () => {
    expect(getStockError(new ApiError("x", 422, "invalid_coupon"))).toBeNull();
    expect(getStockError(new ApiError("x", 500, "insufficient_stock"))).toBeNull();
    expect(getStockError(new Error("x"))).toBeNull();
  });
});

describe("computeLineStock", () => {
  it("flags out-of-stock products and over-quantity lines, sharing stock across lines of a product", () => {
    const a = line({}, 60);
    const b = { ...a, cartItemId: "second", config: { ...a.config, quantity: 60 } };
    expect(computeLineStock([a], { [a.product.id]: { inStock: false, available: 0 } })[a.cartItemId]).toEqual({ kind: "out" });
    expect(computeLineStock([a], { [a.product.id]: { inStock: true, available: 100 } })).toEqual({});
    const both = computeLineStock([a, b], { [a.product.id]: { inStock: true, available: 100 } });
    expect(both[a.cartItemId]).toEqual({ kind: "insufficient", available: 100 });
    expect(both.second).toEqual({ kind: "insufficient", available: 100 });
  });
  it("unknown or untracked stock never blocks", () => {
    const a = line();
    expect(computeLineStock([a], {})).toEqual({});
    expect(computeLineStock([a], { [a.product.id]: { inStock: true, available: null } })).toEqual({});
  });
  it("messages", () => {
    expect(lineStockMessage({ kind: "out" })).toContain("Out of stock");
    expect(lineStockMessage({ kind: "insufficient", available: 1 }, "pcs")).toBe("Only 1 pc left. Please reduce your quantity.");
    expect(lineStockMessage({ kind: "insufficient", available: 40 })).toBe("Only 40 pcs left. Please reduce your quantity.");
  });
});

describe("cart store stock", () => {
  beforeEach(() => useCartStore.setState({ items: [], stockByProduct: {} }));
  it("records server flags from lines and keeps them off stored lines", () => {
    const l = line({ inStock: true, insufficientStock: true, available: 40 });
    useCartStore.getState().applyStockFromLines([l]);
    expect(useCartStore.getState().stockByProduct[l.product.id]).toEqual({ inStock: true, available: 40 });
    useCartStore.getState().setItems([l]);
    expect(useCartStore.getState().items[0].stock).toBeUndefined();
  });
  it("does not change state when nothing differs", () => {
    const l = line({ inStock: true, available: 5 });
    useCartStore.getState().applyStockFromLines([l]);
    const before = useCartStore.getState().stockByProduct;
    useCartStore.getState().applyStockFromLines([l]);
    expect(useCartStore.getState().stockByProduct).toBe(before);
  });
});

describe("out-of-stock UI", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  });
  afterEach(() => vi.unstubAllGlobals());
  const card = toCardProduct(mapCard({ ...cardLegacy, in_stock: false }));
  it("card shows the label and no Configure CTA, still links to the product", () => {
    render(<ProductCard product={card} />);
    expect(screen.getAllByText("Out of stock").length).toBeGreaterThan(0);
    expect(screen.queryByText("Configure")).toBeNull();
    expect(screen.getByLabelText(card.name).getAttribute("href")).toContain(card.slug);
  });
  it("card in stock is unchanged", () => {
    render(<ProductCard product={toCardProduct(mapCard(cardLegacy))} />);
    expect(screen.queryByText("Out of stock")).toBeNull();
    expect(screen.getByText("Configure")).toBeTruthy();
  });
  it("sticky bar disables the button with text", () => {
    vi.stubGlobal("IntersectionObserver", class { constructor(cb: (e: { isIntersecting: boolean }[]) => void) { cb([{ isIntersecting: false }]); } observe() {} disconnect() {} });
    render(<StickyAddToCart productName="x" price="₹1" outOfStock observeRef={{ current: document.createElement("button") }} onAddToCart={() => {}} />);
    expect((screen.getByRole("button", { name: "Out of stock" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
