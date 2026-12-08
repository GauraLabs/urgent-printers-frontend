import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, NetworkError } from "@/lib/api/client";
import { mapCartItem } from "@/lib/api/cart";
import { mapOrderDetail, mapPreview, isPriceChangedError } from "@/lib/api/orders";
import { classifyVerifyError } from "@/features/checkout/verifyOutcome";
import { checkTiming } from "@/features/payments/useOrderPayment";
import { cancelSuccessMessage } from "@/features/account/cancelMessage";
import { cartItemOnSale, orderOnSale, previewRepriced } from "./fixtures/mrp-contract";

const api = vi.hoisted(() => ({
  createOrder: vi.fn(),
  previewOrder: vi.fn(),
  verifyPayment: vi.fn(),
  getOrderById: vi.fn(),
}));
const replace = vi.hoisted(() => vi.fn());
const loadRazorpay = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));

vi.mock("@/lib/api", () => ({ ...api, getOrderOrGone: async (...a: unknown[]) => (await (api.getOrderById as (...x: unknown[]) => unknown)(...a)) ?? null, isPriceChangedError, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getCart: vi.fn(), getSiteStatus: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/razorpay", () => ({ loadRazorpay }));
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/checkout/AddressStep", () => ({
  AddressStep: ({ onNext }: { onNext: (a: unknown) => void }) => (
    <button onClick={() => onNext({ label: "Home", fullName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "IN" })}>address-next</button>
  ),
}));
vi.mock("@/features/checkout/PaymentStep", () => ({
  PaymentStep: ({ onNext }: { onNext: (m: "online") => void }) => <button onClick={() => onNext("online")}>payment-next</button>,
}));

import { CheckoutPageClient } from "@/features/checkout/CheckoutPageClient";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";

const matching = mapPreview({
  ...previewRepriced,
  pricing: { ...previewRepriced.pricing, totalAmount: "949.00" },
  items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
});
const status = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };

function onlineOrder() {
  const base = mapOrderDetail(orderOnSale);
  return { ...base, id: "10", orderNumber: "UP-10", payment: { ...(base.payment ?? {}), razorpayOrderId: "order_x", razorpayKeyId: "rzp_test", amount: 949 } };
}

async function payAndVerifyFails(err: unknown) {
  api.verifyPayment.mockRejectedValue(err);
  api.createOrder.mockResolvedValue(onlineOrder());
  loadRazorpay.mockResolvedValue(true);
  window.Razorpay = class {
    private opts: { handler: (r: Record<string, string>) => void };
    constructor(opts: { handler: (r: Record<string, string>) => void }) {
      this.opts = opts;
    }
    on() {}
    open() {
      void this.opts.handler({ razorpay_order_id: "o", razorpay_payment_id: "p", razorpay_signature: "s" });
    }
  } as unknown as typeof window.Razorpay;
  const user = userEvent.setup();
  render(<CheckoutPageClient siteStatus={status} />);
  await user.click(screen.getByText("address-next"));
  await user.click(screen.getByText("payment-next"));
  const btn = await screen.findByRole("button", { name: /Place Order|Pay/ });
  await waitFor(() => expect(btn).toBeEnabled());
  await user.click(btn);
}

describe("classifyVerifyError", () => {
  it("separates benign, mismatch and unknown failures", () => {
    expect(classifyVerifyError(new ApiError("x", 409, "payment_not_captured"))).toBe("confirming");
    expect(classifyVerifyError(new ApiError("x", 503, "payment_verification_unavailable"))).toBe("confirming");
    expect(classifyVerifyError(new ApiError("x", 409, "payment_amount_mismatch"))).toBe("amount_mismatch");
    expect(classifyVerifyError(new ApiError("x", 400, "invalid_signature"))).toBe("failed");
    expect(classifyVerifyError(new Error("boom"))).toBe("failed");
    expect(classifyVerifyError(new ApiError("x", 409, "payment_refund_pending"))).toBe("refund_pending");
  });
});

describe("cancelSuccessMessage", () => {
  it("explains the refund only for refund_pending", () => {
    expect(cancelSuccessMessage("refund_pending")).toBe("Your order is cancelled. If you paid online, your refund will be processed shortly.");
    expect(cancelSuccessMessage("pending")).toBe("Order cancelled.");
    expect(cancelSuccessMessage(undefined)).toBe("Order cancelled.");
  });
});

describe("checkout verify failure handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete window.Razorpay;
    checkTiming.intervalMs = 5;
    checkTiming.windowMs = 60;
    useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
    useAuthStore.setState({ token: "tok" });
    api.previewOrder.mockResolvedValue(matching);
    api.getOrderById.mockResolvedValue({ paymentStatus: "pending", status: "placed" });
  });
  afterEach(() => {
    delete window.Razorpay;
    checkTiming.intervalMs = 3000;
    checkTiming.windowMs = 120_000;
  });

  it("payment_not_captured shows 'Checking your payment…', locks Pay, and does not leave the page", async () => {
    await payAndVerifyFails(new ApiError("not captured", 409, "payment_not_captured"));
    expect(await screen.findByText("Checking your payment…")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Checking payment/ })).toBeDisabled();
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("payment_verification_unavailable and a network error get the same treatment, and verify is retried with the same payload", async () => {
    await payAndVerifyFails(new ApiError("down", 503, "payment_verification_unavailable"));
    expect(await screen.findByText("Checking your payment…")).toBeInTheDocument();
    await waitFor(() => expect(api.verifyPayment.mock.calls.length).toBeGreaterThan(1));
    for (const call of api.verifyPayment.mock.calls) {
      expect(call[1]).toEqual({ razorpay_order_id: "o", razorpay_payment_id: "p", razorpay_signature: "s" });
    }
    expect(classifyVerifyError(new NetworkError("offline"))).toBe("uncertain");
    expect(classifyVerifyError(new ApiError("x", 502))).toBe("uncertain");
  });

  it("goes to the confirmation page once polling sees the order paid, clearing the cart", async () => {
    api.getOrderById.mockResolvedValue({ paymentStatus: "paid", status: "confirmed" });
    await payAndVerifyFails(new ApiError("not captured", 409, "payment_not_captured"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(toast.success).toHaveBeenCalled();
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("a verify retry that succeeds settles as paid", async () => {
    api.verifyPayment.mockRejectedValueOnce(new ApiError("down", 503, "payment_verification_unavailable")).mockResolvedValue(undefined);
    await payAndVerifyFails(new ApiError("down", 503, "payment_verification_unavailable"));
    api.verifyPayment.mockReset().mockResolvedValue(undefined);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
  });

  it("after the checking window it says 'Still checking', offers Check again and contact, and still never unlocks Pay", async () => {
    await payAndVerifyFails(new ApiError("not captured", 409, "payment_not_captured"));
    expect(await screen.findByText("Still checking")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/contact");
    expect(screen.getByRole("button", { name: /Checking payment/ })).toBeDisabled();
    expect(replace).not.toHaveBeenCalled();
    api.getOrderById.mockResolvedValue({ paymentStatus: "paid", status: "confirmed" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
  });

  it("payment_amount_mismatch is a real error naming the order, and keeps Pay locked", async () => {
    await payAndVerifyFails(new ApiError("mismatch", 409, "payment_amount_mismatch"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "There was a problem confirming your payment amount. Please contact support with order #UP-10.",
        expect.anything()
      )
    );
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Checking payment/ })).toBeDisabled();
  });

  it("unknown failures keep the contact-support message", async () => {
    await payAndVerifyFails(new ApiError("bad", 400, "invalid_signature"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Payment received but confirmation failed. Contact support with order #UP-10.",
        expect.anything()
      )
    );
  });
});

describe("payment_refund_pending (the server's own reason: expired order, duplicate payment, ...)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete window.Razorpay;
    checkTiming.intervalMs = 5;
    checkTiming.windowMs = 60;
    useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
    useAuthStore.setState({ token: "tok" });
    api.previewOrder.mockResolvedValue(matching);
    api.getOrderById.mockResolvedValue({ paymentStatus: "pending", status: "placed" });
  });
  afterEach(() => {
    delete window.Razorpay;
    checkTiming.intervalMs = 3000;
    checkTiming.windowMs = 120_000;
  });
  const refundErr = (message = "This payment duplicates an order you already paid for, so it will be refunded in full.") =>
    new ApiError(message, 409, "payment_refund_pending");

  it("shows the server's message persistently, goes to the order page, keeps the cart, never says placed", async () => {
    await payAndVerifyFails(refundErr());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/account/orders/10"));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("duplicates an order you already paid for"), expect.objectContaining({ duration: Infinity }));
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/expired/), expect.anything());
    expect(toast.success).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalledWith("/checkout/confirmation/10");
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("falls back to a neutral message when the server sends none", async () => {
    await payAndVerifyFails(new ApiError("API 409: /orders/10/payment/verify", 409, "payment_refund_pending"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/refunded in full/), expect.objectContaining({ duration: Infinity })));
  });

  it("releases the idempotency key: paying again is a fresh order request", async () => {
    await payAndVerifyFails(refundErr());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/account/orders/10"));
    const user = userEvent.setup();
    const btn = await screen.findByRole("button", { name: /Place Order|Pay/ });
    await waitFor(() => expect(btn).toBeEnabled());
    await user.click(btn);
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    const keys = api.createOrder.mock.calls.map((c) => c[2].idempotencyKey);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("a refund seen while checking gets the same treatment", async () => {
    api.getOrderById.mockResolvedValue({ paymentStatus: "refund_pending", status: "cancelled" });
    await payAndVerifyFails(new ApiError("not captured", 409, "payment_not_captured"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/account/orders/10"));
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/refunded in full/), expect.objectContaining({ duration: Infinity }));
    expect(toast.success).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toHaveLength(1);
  });
});
