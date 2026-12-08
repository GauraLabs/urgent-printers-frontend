import { capDiscountToMinPayable, estimateOrderTotal } from "@/lib/constants/shipping";
import type { AppliedCoupon, CartItem, OrderPreview } from "@/types";

export interface ReviewPricing {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
}

/**
 * The amounts the review step shows: the server preview when there is one, otherwise the client
 * estimate. Checkout sends `total` as expectedTotal, so what is displayed is what is guarded.
 */
export function computeReviewPricing(items: CartItem[], coupon: AppliedCoupon | null, preview: OrderPreview | null): ReviewPricing {
  const subtotal = items.reduce((s, i) => s + i.totalPrice, 0);
  const discount = preview?.pricing.discountAmount ?? capDiscountToMinPayable(subtotal, coupon?.discountAmount ?? 0);
  const shipping = preview?.pricing.shippingCost ?? estimateOrderTotal(subtotal, discount).shipping;
  const total = preview?.pricing.totalAmount ?? estimateOrderTotal(subtotal, discount).total;
  return { subtotal, discount, shipping, total: Math.round((total + Number.EPSILON) * 100) / 100 };
}
