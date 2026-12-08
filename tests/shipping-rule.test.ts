import { describe, it, expect } from "vitest";
import { MIN_PAYABLE, capDiscountToMinPayable, SHIPPING_COST, SHIPPING_THRESHOLD, amountToFreeShipping, estimateOrderTotal, shippingFor } from "@/lib/constants/shipping";
import { buildClientPricing } from "@/features/checkout/clientPricing";
import { checkoutFixture, paise } from "./fixtures/parity";
import type { AppliedCoupon, CartItem } from "@/types";

const item = (total: number): CartItem => ({
  cartItemId: "a", product: { id: "1", slug: "a", name: "A", images: [], categoryName: "", categorySlug: "" },
  config: { quantity: 1, turnaroundId: "std", turnaroundLabel: "S", turnaroundExtraCost: 0 },
  pricePerUnit: total, totalPrice: total,
} as CartItem);
const coupon = (amount: number): AppliedCoupon => ({ code: "X", discountType: "flat", discountValue: amount, discountAmount: amount, description: null, message: "" });

describe("free-shipping rule (judged on the items subtotal before the coupon)", () => {
  it("is free at and above the threshold, else the flat cost", () => {
    expect(shippingFor(998.99)).toBe(SHIPPING_COST);
    expect(shippingFor(SHIPPING_THRESHOLD)).toBe(0);
    expect(shippingFor(1000)).toBe(0);
  });

  it("a coupon never raises the price: 1000 - 50 ships free", () => {
    expect(estimateOrderTotal(1000, 50)).toEqual({ shipping: 0, total: 950 });
    expect(estimateOrderTotal(998, 50)).toEqual({ shipping: 99, total: 1047 });
    expect(estimateOrderTotal(1000, 1000)).toEqual({ shipping: 0, total: MIN_PAYABLE });
  });

  it("amountToFreeShipping is never negative", () => {
    expect(amountToFreeShipping(900)).toBe(99);
    expect(amountToFreeShipping(999)).toBe(0);
    expect(amountToFreeShipping(5000)).toBe(0);
  });

  it("client pricing uses the same rule", () => {
    expect(buildClientPricing([item(1000)], coupon(50))?.total).toBe(950);
    expect(buildClientPricing([item(900)], coupon(50))?.total).toBe(949);
  });
});

describe("backend parity fixture (pre-coupon rule)", () => {
  const { carts } = checkoutFixture();
  it("every previewed cart ships free exactly when the items subtotal reaches 999", () => {
    for (const c of carts.filter((x) => !x.err)) {
      expect(c.e!.shipping, c.id).toBe(c.e!.subtotal >= 99900 ? 0 : 9900);
      expect(c.e!.total, c.id).toBe(c.e!.subtotal - c.e!.discount + c.e!.shipping);
    }
  });

  it("a coupon that would take the total below 99 is capped: every such cart totals exactly 9900 paise", () => {
    const capped = carts.filter((c) => !c.err && c.e!.total === 9900 && c.e!.discount > 0);
    expect(capped.length).toBeGreaterThan(0);
    expect(carts.some((c) => c.err === "invalid_order_total")).toBe(false);
    for (const c of capped) expect(paise(estimateOrderTotal(c.e!.subtotal / 100, c.e!.discount / 100).total), c.id).toBe(9900);
  });

  it("the client estimate uses the server's discount and holds a stale one to the floor", () => {
    expect(capDiscountToMinPayable(1000, 901)).toBe(901);
    expect(capDiscountToMinPayable(1000, 1000)).toBe(901);
    expect(capDiscountToMinPayable(500, 500)).toBe(500);
    expect(capDiscountToMinPayable(500, 700)).toBe(500);
    expect(capDiscountToMinPayable(200, 10)).toBe(10);
    expect(estimateOrderTotal(300, 5000).total).toBe(MIN_PAYABLE);
    expect(buildClientPricing([item(1000)], coupon(1000))?.total).toBe(MIN_PAYABLE);
  });
});
