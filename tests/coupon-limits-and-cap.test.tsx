import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, apiFetch } from "@/lib/api/client";
import { isInfrastructureFailure, isCouponRateLimitedError } from "@/lib/api/errorClassification";
import { mapCartItem } from "@/lib/api/cart";
import { mapCoupon } from "@/lib/api/coupons";
import { mapOrderDetail, mapPreview } from "@/lib/api/orders";
import { computeReviewPricing } from "@/features/checkout/reviewPricing";
import { cartItemOnSale, couponExclusive, orderOnSale, previewRepriced } from "./fixtures/mrp-contract";
import type { AppliedCoupon, CartItem } from "@/types";

const api = vi.hoisted(() => ({ createOrder: vi.fn(), previewOrder: vi.fn(), verifyPayment: vi.fn(), validateCoupon: vi.fn() }));
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
const degraded = vi.hoisted(() => ({ reportFailure: vi.fn(), reportRecovery: vi.fn() }));
const route = vi.hoisted(() => ({ orderId: "10" }));

vi.mock("@/lib/api", () => ({ ...api, isPriceChangedError: () => false, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getCart: vi.fn(), getSiteStatus: vi.fn(), getOrderById: vi.fn(), lookupProductBySlug: vi.fn().mockResolvedValue({ status: "gone" }), cancelOrder: vi.fn(), downloadReceipt: vi.fn() }));
vi.mock("@/lib/api/coupons", async (orig) => ({ ...(await orig<typeof import("@/lib/api/coupons")>()), validateCoupon: api.validateCoupon }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, useParams: () => ({ orderId: route.orderId, id: route.orderId }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/site-status/degradedStore", () => ({ useDegradedStore: { getState: () => degraded } }));
vi.mock("@/features/checkout/AddressStep", () => ({
  AddressStep: ({ onNext }: { onNext: (a: unknown) => void }) => (
    <button onClick={() => onNext({ label: "Home", fullName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "IN" })}>address-next</button>
  ),
}));
vi.mock("@/features/checkout/PaymentStep", () => ({
  PaymentStep: ({ onNext }: { onNext: (m: "cod") => void }) => <button onClick={() => onNext("cod")}>payment-next</button>,
}));

import { CheckoutPageClient } from "@/features/checkout/CheckoutPageClient";
import { CouponRow } from "@/features/cart/CouponRow";
import { couponCheckWaitMs, revalidateAppliedCoupon } from "@/features/cart/couponRevalidation";
import { trackConnectivity } from "@/features/site-status/trackConnectivity";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";

const site = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };
const LIMITED = "Too many coupon attempts. Please wait a minute and try again.";
const limited = (retryAfter?: number) => new ApiError(LIMITED, 429, "coupon_rate_limited", undefined, retryAfter);
const save50 = mapCoupon(couponExclusive);
const matching = mapPreview({
  ...previewRepriced,
  pricing: { ...previewRepriced.pricing, subtotal: "900.00", discountAmount: "0.00", couponCode: undefined, shippingCost: "49.00", totalAmount: "949.00" },
  items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
});
const line = (total: number): CartItem => ({
  cartItemId: "a", product: { id: "1", slug: "a", name: "A", images: [], categoryName: "", categorySlug: "" },
  config: { quantity: 1, turnaroundId: "std", turnaroundLabel: "S", turnaroundExtraCost: 0 }, pricePerUnit: total, totalPrice: total,
} as CartItem);

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/checkout");
  useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
  useAuthStore.setState({ token: "tok" });
});
afterEach(() => vi.unstubAllGlobals());

describe("discount_capped", () => {
  it("is mapped from validate and shown as one short line near the applied coupon", () => {
    expect(mapCoupon({ ...couponExclusive, discount_capped: true }).discountCapped).toBe(true);
    expect(mapCoupon(couponExclusive).discountCapped).toBeUndefined();
    useCartStore.setState({ items: [line(1000)], appliedCoupon: mapCoupon({ ...couponExclusive, discount_amount: 901, discount_capped: true }) });
    render(<CouponRow items={[line(1000)]} subtotal={1000} discount={901} />);
    expect(screen.getByText("Discount limited: minimum payable is ₹99.")).toBeInTheDocument();
  });

  it("is absent when the discount was not limited", () => {
    useCartStore.setState({ items: [line(1000)], appliedCoupon: save50 });
    render(<CouponRow items={[line(1000)]} subtotal={1000} discount={50} />);
    expect(screen.queryByText(/Discount limited/)).toBeNull();
  });

  it("a stale discount after a cart edit never shows or sends a total below 99", () => {
    const stale: AppliedCoupon = { ...save50, discountAmount: 900 };
    expect(computeReviewPricing([line(500)], stale, null)).toMatchObject({ discount: 500, shipping: 99, total: 99 });
    expect(computeReviewPricing([line(1000)], { ...stale, discountAmount: 1000 }, null).total).toBe(99);
    expect(computeReviewPricing([line(1000)], { ...stale, discountAmount: 901 }, null).total).toBe(99);
    expect(computeReviewPricing([line(1000)], { ...stale, discountAmount: 50 }, null).total).toBe(950);
  });
});

describe("429 coupon_rate_limited", () => {
  it("apiFetch keeps the server message and Retry-After; it is not an outage", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: LIMITED, error: "coupon_rate_limited" }), { status: 429, headers: { "Retry-After": "42", "Content-Type": "application/json" } })));
    const err = await apiFetch("/coupons/validate", { method: "POST" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe(LIMITED);
    expect((err as ApiError).retryAfterSeconds).toBe(42);
    expect(isCouponRateLimitedError(err)).toBe(true);
    expect(isInfrastructureFailure(err)).toBe(false);
    await expect(trackConnectivity(Promise.reject(err))).rejects.toBe(err);
    expect(degraded.reportFailure).not.toHaveBeenCalled();
  });

  it("Apply shows the server message inline in the coupon form", async () => {
    const user = userEvent.setup();
    api.validateCoupon.mockRejectedValue(limited(30));
    render(<CouponRow items={[line(1000)]} subtotal={1000} discount={0} />);
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "save50");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(LIMITED);
    expect(screen.getByLabelText("Coupon code")).toBeInTheDocument();
  });

  it("background revalidation keeps the coupon, stays quiet, and does not ask again inside the window", async () => {
    useCartStore.setState({ appliedCoupon: save50 });
    api.validateCoupon.mockRejectedValue(limited(30));
    expect(await revalidateAppliedCoupon("tok")).toBe("kept");
    expect(useCartStore.getState().appliedCoupon?.code).toBe("SAVE50");
    expect(toast.error).not.toHaveBeenCalled();
    expect(couponCheckWaitMs()).toBeGreaterThan(25_000);
    expect(await revalidateAppliedCoupon("tok")).toBe("kept");
    expect(api.validateCoupon).toHaveBeenCalledTimes(1);
  });

  it("a preview 429 shows the message, keeps the coupon, holds Pay, and Retry recovers", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockRejectedValueOnce(limited()).mockResolvedValue(matching);
    render(<CheckoutPageClient siteStatus={site} />);
    await user.click(screen.getByText("address-next"));
    await user.click(screen.getByText("payment-next"));
    expect(await screen.findByText(LIMITED, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Coupon check paused/);
    expect(useCartStore.getState().appliedCoupon?.code).toBe("SAVE50");
    expect(screen.getByRole("button", { name: /Place Order/ })).toBeDisabled();
    expect(degraded.reportFailure).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Retry/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Place Order/ })).toBeEnabled());
    expect(screen.queryByText(/Coupon check paused/)).toBeNull();
  });

  it("a preview 429 can be cleared by removing the coupon", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockRejectedValueOnce(limited()).mockResolvedValue(matching);
    render(<CheckoutPageClient siteStatus={site} />);
    await user.click(screen.getByText("address-next"));
    await user.click(screen.getByText("payment-next"));
    await screen.findByText(/Coupon check paused/);
    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Place Order/ })).toBeEnabled());
    expect(useCartStore.getState().appliedCoupon).toBeNull();
  });

  it("a create 429 shows the message, keeps the coupon and the cart, and is not a connectivity failure", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder.mockRejectedValue(limited());
    render(<CheckoutPageClient siteStatus={site} />);
    await user.click(screen.getByText("address-next"));
    await user.click(screen.getByText("payment-next"));
    const pay = await screen.findByRole("button", { name: /Place Order/ });
    await waitFor(() => expect(pay).toBeEnabled());
    await user.click(pay);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(LIMITED));
    expect(await screen.findByText(/Coupon check paused/)).toBeInTheDocument();
    expect(useCartStore.getState().appliedCoupon?.code).toBe("SAVE50");
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/connection/i), expect.anything());
    expect(screen.getByRole("button", { name: /Place Order/ })).toBeDisabled();
  });
});

describe("coupon messages", () => {
  it("the server's own message is kept and reads well in 'Coupon X removed — <message>'", async () => {
    useCartStore.setState({ appliedCoupon: save50 });
    const { CouponRejectedError } = await import("@/lib/api/coupons");
    api.validateCoupon.mockRejectedValue(new CouponRejectedError("This coupon code isn't valid."));
    // Not rate limited any more: wait out the earlier window by using force.
    expect(await revalidateAppliedCoupon("tok", { force: true })).toBe("removed");
    expect(toast.error).toHaveBeenCalledWith("Coupon SAVE50 removed — This coupon code isn't valid.");
  });
});

describe("cancelled / refunded order pages say only what is true", () => {
  const order = (status: string, paymentStatus: string, paymentMethod = "online") =>
    ({ ...mapOrderDetail(orderOnSale), id: "10", status, paymentStatus, paymentMethod }) as ReturnType<typeof mapOrderDetail>;

  async function confirmation(o: ReturnType<typeof order> | null) {
    const lib = await import("@/lib/api");
    if (o) vi.mocked(lib.getOrderById).mockResolvedValue(o);
    else vi.mocked(lib.getOrderById).mockResolvedValue(null);
    const { default: Page } = await import("@/app/checkout/confirmation/[orderId]/page");
    render(<Page />);
  }
  async function orderPage(o: ReturnType<typeof order>) {
    const lib = await import("@/lib/api");
    vi.mocked(lib.getOrderById).mockResolvedValue(o);
    const { default: Page } = await import("@/app/account/orders/[id]/page");
    render(<Page />);
  }
  const noSuccessExtras = () => {
    expect(screen.queryByText("Order Confirmed!")).toBeNull();
    expect(screen.queryByText(/What happens next/)).toBeNull();
    expect(screen.queryByText(/in cash/)).toBeNull();
    expect(screen.queryByText(/Pay on arrival/)).toBeNull();
    expect(screen.queryByText(/WhatsApp/i)).toBeNull();
  };

  it.each([
    ["refund_pending", "online", "Order cancelled — refund on the way", /refunding your payment to your original payment method/],
    ["refunded", "online", "Order cancelled — payment refunded", null],
    ["pending", "online", "Order cancelled", null],
    ["pending", "cod", "Order cancelled", null],
    ["awaiting_payment", "online", "Order cancelled", null],
  ] as const)("confirmation, cancelled + %s (%s): heading 'Order cancelled', notice %s, no success extras", async (pay, method, title, body) => {
    await confirmation(order("cancelled", pay, method));
    expect(await screen.findByRole("heading", { name: "Order cancelled" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(title);
    if (body) expect(screen.getByRole("status")).toHaveTextContent(body);
    else if (title === "Order cancelled") expect(screen.getByRole("status")).not.toHaveTextContent(/refund/i);
    noSuccessExtras();
  });

  it("never claims 'expired' or 'not placed' on a cancelled order", async () => {
    await confirmation(order("cancelled", "refund_pending"));
    await screen.findByRole("heading", { name: "Order cancelled" });
    expect(screen.queryByText(/expired|not placed/i)).toBeNull();
  });

  it("a partially refunded order that was placed stays a normal confirmation", async () => {
    await confirmation(order("confirmed", "partially_refunded"));
    expect(await screen.findByRole("heading", { name: "Order Confirmed!" })).toBeInTheDocument();
    expect(screen.getByText("Partially refunded")).toBeInTheDocument();
  });

  it("a refund on a delivered order is a normal page with its refund label", async () => {
    await confirmation(order("delivered", "refunded"));
    expect(await screen.findByRole("heading", { name: "Order Confirmed!" })).toBeInTheDocument();
    expect(screen.getByText("Refunded")).toBeInTheDocument();
  });

  it("refunded without being cancelled is not treated as cancelled", async () => {
    await confirmation(order("refund_initiated", "refund_pending"));
    expect(await screen.findByText("Refund pending")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Order cancelled" })).toBeNull();
  });

  it("an order that fails to load keeps today's 'Order Confirmed!' fallback", async () => {
    await confirmation(null);
    expect(await screen.findByRole("heading", { name: "Order Confirmed!" })).toBeInTheDocument();
  });

  it("order page: cancelled + refund_pending, refunded and unpaid", async () => {
    await orderPage(order("cancelled", "refund_pending"));
    expect(await screen.findByText("Order cancelled — refund on the way")).toBeInTheDocument();
    expect(screen.getByText(/· Refund pending/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Complete Payment/ })).toBeNull();
    expect(screen.queryByText(/expired|not placed/i)).toBeNull();
  });

  it("order page: cancelled + refunded", async () => {
    await orderPage(order("cancelled", "refunded"));
    expect(await screen.findByText("Order cancelled — payment refunded")).toBeInTheDocument();
  });

  it("order page: cancelled with nothing paid mentions no refund", async () => {
    await orderPage(order("cancelled", "pending", "cod"));
    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("Order cancelled");
    expect(notice).not.toHaveTextContent(/refund/i);
  });

  it("order page: a refund on a delivered order shows only its label, no cancelled notice", async () => {
    await orderPage(order("delivered", "refunded"));
    expect(await screen.findByText(/· Refunded/)).toBeInTheDocument();
    expect(screen.queryByText(/Order cancelled/)).toBeNull();
  });
});
