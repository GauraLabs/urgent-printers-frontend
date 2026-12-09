/** Orders whose items subtotal is at or above this (GST-inclusive, judged BEFORE any coupon) ship free. */
export const SHIPPING_THRESHOLD = 999;
export const SHIPPING_COST = 99;

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** The one shipping rule: free from SHIPPING_THRESHOLD on the items subtotal before the coupon, else SHIPPING_COST. */
export function shippingFor(itemsSubtotal: number): number {
  return round2(itemsSubtotal) >= SHIPPING_THRESHOLD ? 0 : SHIPPING_COST;
}

/** How much more items subtotal earns free shipping; 0 once it is free (never negative). */
export function amountToFreeShipping(itemsSubtotal: number): number {
  return Math.max(0, round2(SHIPPING_THRESHOLD - round2(itemsSubtotal)));
}

/** An order total never goes below this: the server caps a coupon's discount to keep it. */
export const MIN_PAYABLE = 99;

/**
 * A discount the server computed, held to the minimum-payable floor. The server's figure already respects
 * it; this only stops a stale one (cart edited, revalidation pending) from showing or sending a lower total.
 * It never recomputes a percentage.
 */
export function capDiscountToMinPayable(itemsSubtotal: number, discount: number): number {
  const room = Math.max(0, round2(itemsSubtotal + shippingFor(itemsSubtotal) - MIN_PAYABLE));
  return Math.min(Math.max(0, discount), room);
}

/** total = subtotal - discount + shipping, with shipping decided on the pre-coupon subtotal. */
export function estimateOrderTotal(itemsSubtotal: number, discount: number): { shipping: number; total: number } {
  const shipping = shippingFor(itemsSubtotal);
  return { shipping, total: round2(itemsSubtotal - capDiscountToMinPayable(itemsSubtotal, discount) + shipping) };
}

/** /policies/shipping: "Standard (5-7 business days)". */
export const STANDARD_TRANSIT_DAYS = { min: 5, max: 7 } as const;
/** /policies/shipping: "Standard turnaround is 2-3 business days before dispatch". */
export const DEFAULT_HANDLING_DAYS = { min: 2, max: 3 } as const;
/** /policies/returns: quality issues must be reported within 7 days of delivery. */
export const RETURN_WINDOW_DAYS = 7;

/** An unpaid online order is held this long, then cancelled automatically (backend ORDER_PAYMENT_WINDOW_MINUTES). */
export const PAYMENT_WINDOW_MINUTES = 30;
/** /policies/returns: we start an approved refund within this many business days; the bank may take longer. */
export const REFUND_START_BUSINESS_DAYS = { min: 3, max: 5 } as const;
export const BANK_REFUND_BUSINESS_DAYS = { min: 5, max: 7 } as const;
/** Shown as "Last updated" on every policy page. */
export const POLICIES_LAST_UPDATED = "December 2026";
