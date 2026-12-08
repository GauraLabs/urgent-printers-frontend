import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";
import { mapCartItem } from "@/lib/api/cart";
import { mapPreview } from "@/lib/api/orders";
import { mapCoupon } from "@/lib/api/coupons";
import { cartItemOnSale, couponExclusive, previewRepriced } from "./fixtures/mrp-contract";
import type { OrderPreview } from "@/types";

const api = vi.hoisted(() => ({ createOrder: vi.fn(), previewOrder: vi.fn(), verifyPayment: vi.fn(), validateCoupon: vi.fn(), reval: vi.fn() }));
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));

vi.mock("@/lib/api", () => ({ ...api, isPriceChangedError: () => false, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getCart: vi.fn(), getSiteStatus: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/cart/couponRevalidation", () => ({ revalidateAppliedCoupon: (...args: unknown[]) => api.reval(...args) }));
vi.mock("@/features/checkout/AddressStep", () => ({
  AddressStep: ({ onNext }: { onNext: (a: unknown) => void }) => (
    <button onClick={() => onNext({ label: "Home", fullName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "IN" })}>address-next</button>
  ),
}));
vi.mock("@/features/checkout/PaymentStep", () => ({
  PaymentStep: ({ onNext, onBack, initialMethod }: { onNext: (m: "cod" | "online") => void; onBack: () => void; initialMethod?: string }) => (
    <div>
      <span>payment-step:{initialMethod}</span>
      <button onClick={() => onNext("cod")}>payment-next</button>
      <button onClick={onBack}>payment-back</button>
    </div>
  ),
}));

import { CheckoutPageClient } from "@/features/checkout/CheckoutPageClient";
import { STEP_HEADING_ID } from "@/features/checkout/stepHeading";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";

const site = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };
const previewWith = (over: Record<string, string>): OrderPreview =>
  mapPreview({
    ...previewRepriced,
    pricing: { ...previewRepriced.pricing, subtotal: "900.00", discountAmount: "0.00", shippingCost: "49.00", totalAmount: "949.00", ...over },
    items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
  });
const noCoupon = previewWith({});
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const save50 = mapCoupon(couponExclusive);

async function toReview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText("address-next"));
  await user.click(screen.getByText("payment-next"));
}
const payButton = () => screen.getByRole("button", { name: /Place Order|Verifying order|Placing Order/ });

beforeEach(() => {
  vi.clearAllMocks();
  api.reval.mockResolvedValue("skipped");
  window.history.replaceState(null, "", "/checkout");
  useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
  useAuthStore.setState({ token: "tok" });
});
afterEach(() => vi.useRealTimers());

describe("review coupon row", () => {
  it("applying re-previews against the new coupon, holds Pay until it settles, and drops a slower older preview", async () => {
    const user = userEvent.setup();
    const applied = deferred<OrderPreview>();
    api.previewOrder.mockResolvedValueOnce(noCoupon).mockReturnValueOnce(applied.promise).mockResolvedValueOnce(noCoupon);
    api.validateCoupon.mockResolvedValue(save50);

    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(payButton()).toHaveTextContent("₹949.00");

    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "save50");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(2));
    expect(api.previewOrder.mock.calls[1][0].couponCode).toBe("SAVE50");
    expect(payButton()).toBeDisabled();
    expect(screen.getByText(/SAVE50 applied · you save ₹50.00/)).toBeInTheDocument();

    // Remove it while that preview is still in flight: a newer preview without the coupon is requested.
    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(3));
    expect(api.previewOrder.mock.calls[2][0].couponCode).toBeUndefined();
    await waitFor(() => expect(payButton()).toBeEnabled());

    // The slow older preview (with the coupon) arrives late and must not overwrite the newer one.
    await act(async () => applied.resolve(previewWith({ discountAmount: "50.00", totalAmount: "899.00", couponCode: "SAVE50" })));
    expect(payButton()).toHaveTextContent("₹949.00");
    expect(payButton()).toBeEnabled();
    expect(useCartStore.getState().appliedCoupon).toBeNull();
  });

  it("shows the sheet error as an alert and keeps the sheet open on a rejected code", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    api.validateCoupon.mockRejectedValue(new Error("Coupon has expired"));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    const input = screen.getByLabelText("Coupon code");
    expect(input).toHaveAttribute("autocapitalize", "characters");
    expect(input).toHaveAttribute("autocomplete", "off");
    await user.type(input, "old");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupon has expired");
    expect(api.previewOrder).toHaveBeenCalledTimes(1);
  });

  it("a definitive invalid_order_total shows its message, no 'still place the order', Pay off, and Remove recovers", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder
      .mockRejectedValueOnce(new ApiError("Order total is invalid", 422, "invalid_order_total"))
      .mockResolvedValueOnce(noCoupon);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);

    const alert = await screen.findByText(/Order total is invalid/);
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText(/You can still place the order/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(payButton()).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(screen.queryByText(/Order total is invalid/)).toBeNull();
  });

  it("removing a coupon whose follow-up preview fails leaves a usable review", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockResolvedValueOnce(previewWith({ discountAmount: "50.00", totalAmount: "899.00" })).mockRejectedValueOnce(new ApiError("boom", 500));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    expect(await screen.findByText(/You can still place the order/)).toBeInTheDocument();
    await waitFor(() => expect(payButton()).toBeEnabled());
  });

  it("the row is disabled while an order is being placed", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockResolvedValue(previewWith({ discountAmount: "50.00", totalAmount: "899.00" }));
    api.createOrder.mockReturnValue(new Promise(() => {}));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await user.click(payButton());
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove coupon SAVE50" })).toBeDisabled());
  });
});

describe("step history", () => {
  const search = () => window.location.search;

  it("gives each step an entry; Back walks 3 -> 2 -> 1 and Forward returns, rerunning the preview on step 3", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    render(<CheckoutPageClient siteStatus={site} />);
    await user.click(screen.getByText("address-next"));
    expect(search()).toBe("?step=payment");
    await user.click(screen.getByText("payment-next"));
    expect(search()).toBe("?step=review");
    await screen.findByRole("button", { name: /Place Order/ });
    expect(api.previewOrder).toHaveBeenCalledTimes(1);

    act(() => window.history.back());
    await screen.findByText("payment-next");
    expect(search()).toBe("?step=payment");
    act(() => window.history.back());
    await screen.findByText("address-next");
    expect(search()).toBe("");

    act(() => window.history.forward());
    await screen.findByText("payment-next");
    expect(screen.getByText("payment-step:cod")).toBeInTheDocument();
    act(() => window.history.forward());
    await screen.findByRole("button", { name: /Place Order/ });
    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(2));
  });

  it("the on-page Back button steps back without adding history entries", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    const length = window.history.length;
    await user.click(screen.getByRole("button", { name: "← Back" }));
    await screen.findByText("payment-back");
    expect(search()).toBe("?step=payment");
    expect(window.history.length).toBe(length);
    await user.click(screen.getByText("payment-back"));
    await screen.findByText("address-next");
    expect(window.history.length).toBe(length);
  });

  it("a deep link to a later step without an address falls back to step 1 and fixes the URL", async () => {
    window.history.replaceState(null, "", "/checkout?step=review");
    render(<CheckoutPageClient siteStatus={site} />);
    expect(screen.getByText("address-next")).toBeInTheDocument();
    expect(search()).toBe("");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("an empty cart (e.g. still restoring from the server) shows an empty state, never a payable step, and is not bounced", async () => {
    useCartStore.setState({ items: [] });
    window.history.replaceState(null, "", "/checkout?step=payment");
    render(<CheckoutPageClient siteStatus={site} />);
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
    expect(screen.queryByText("address-next")).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
    act(() => useCartStore.setState({ items: [mapCartItem(cartItemOnSale)] }));
    expect(await screen.findByText("address-next")).toBeInTheDocument();
  });

  it("keeps Next's own history state (__NA) on every entry it writes, so Back never reloads the page", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    window.history.replaceState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: "tree" }, "", "/checkout");
    render(<CheckoutPageClient siteStatus={site} />);
    expect(window.history.state).toMatchObject({ __NA: true, checkoutStep: 1 });
    await user.click(screen.getByText("address-next"));
    expect(window.history.state).toMatchObject({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: "tree", checkoutStep: 2 });
    await user.click(screen.getByText("payment-next"));
    expect(window.history.state).toMatchObject({ __NA: true, checkoutStep: 3 });
  });

  it("Back does not change step while an order is being placed", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    api.createOrder.mockReturnValue(new Promise(() => {}));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await user.click(payButton());
    await screen.findByRole("button", { name: /Placing Order/ });

    act(() => window.history.back());
    await waitFor(() => expect(search()).toBe("?step=review"));
    expect(screen.getByRole("button", { name: /Placing Order/ })).toBeInTheDocument();
    expect(screen.queryByText("payment-back")).toBeNull();
  });

  it("each step change scrolls the stepper into view and focuses the new heading; reduced motion is instant", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    render(<CheckoutPageClient siteStatus={site} />);
    expect(scroll).not.toHaveBeenCalled();
    await toReview(user);
    await waitFor(() => expect(scroll).toHaveBeenLastCalledWith({ block: "start", behavior: "smooth" }));
    await waitFor(() => expect(document.activeElement?.id).toBe(STEP_HEADING_ID));

    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} });
    try {
      act(() => window.history.back());
      await screen.findByText("payment-back");
      await waitFor(() => expect(scroll).toHaveBeenLastCalledWith({ block: "start", behavior: "instant" }));
    } finally {
      // @ts-expect-error restoring jsdom's missing matchMedia
      delete window.matchMedia;
    }
  });
});


describe("review keeps Pay and the coupon in step", () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  it("a user apply/remove runs exactly one preview each (no double from the drift check)", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(noCoupon);
    api.validateCoupon.mockResolvedValue(save50);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "save50");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(payButton()).toBeEnabled());
    await settle();
    expect(api.previewOrder).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    await waitFor(() => expect(payButton()).toBeEnabled());
    await settle();
    expect(api.previewOrder).toHaveBeenCalledTimes(3);
  });

  it("a coupon dropped by background revalidation re-previews with Pay held, and the row follows", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    const next = deferred<OrderPreview>();
    api.previewOrder.mockResolvedValueOnce(previewWith({ discountAmount: "50.00", totalAmount: "899.00" })).mockReturnValueOnce(next.promise);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(payButton()).toHaveTextContent("₹899.00");

    act(() => useCartStore.setState({ appliedCoupon: null }));
    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(2));
    expect(api.previewOrder.mock.calls[1][0].couponCode).toBeUndefined();
    expect(payButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: /Apply coupon/ })).toBeInTheDocument();
    await act(async () => next.resolve(noCoupon));
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(payButton()).toHaveTextContent("₹949.00");
  });

  it("a refreshed discount amount re-previews too, but not when nothing changed", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockResolvedValue(previewWith({ discountAmount: "50.00", totalAmount: "899.00" }));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await settle();
    expect(api.previewOrder).toHaveBeenCalledTimes(1);
    act(() => useCartStore.setState({ appliedCoupon: { ...save50, discountAmount: 40 } }));
    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(2));
  });

  it("never re-previews mid-placement, and re-checks once placing ends", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    const placing = deferred<never>();
    api.previewOrder.mockResolvedValue(previewWith({ discountAmount: "50.00", totalAmount: "899.00" }));
    api.createOrder.mockReturnValue(placing.promise);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await user.click(payButton());
    await screen.findByRole("button", { name: /Placing Order/ });

    act(() => useCartStore.setState({ appliedCoupon: null }));
    await settle();
    expect(api.previewOrder).toHaveBeenCalledTimes(1);

    await act(async () => placing.reject(new ApiError("boom", 500)));
    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(2));
    expect(api.previewOrder.mock.calls[1][0].couponCode).toBeUndefined();
  });

  it("holds Pay from the moment step 3 opens, through the coupon recheck, and releases on every path", async () => {
    const user = userEvent.setup();
    const recheck = deferred<string>();
    api.reval.mockReturnValue(recheck.promise);
    api.previewOrder.mockResolvedValue(noCoupon);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    expect(screen.getByRole("button", { name: /Verifying order/ })).toBeDisabled();
    expect(api.previewOrder).not.toHaveBeenCalled();
    await act(async () => recheck.reject(new Error("network")));
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(api.previewOrder).toHaveBeenCalledTimes(1);
  });

  it("leaving step 3 during the recheck never leaves Pay held", async () => {
    const user = userEvent.setup();
    const recheck = deferred<string>();
    api.reval.mockReturnValue(recheck.promise);
    api.previewOrder.mockResolvedValue(noCoupon);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    act(() => window.history.back());
    await screen.findByText("payment-back");
    await act(async () => recheck.resolve("valid"));
    expect(api.previewOrder).not.toHaveBeenCalled();
    act(() => window.history.forward());
    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(1));
    api.reval.mockResolvedValue("skipped");
    await waitFor(() => expect(payButton()).toBeEnabled());
  });

  it("with no session token the review is not left in a held state", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ token: null });
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    expect(screen.queryByRole("button", { name: /Verifying order/ })).toBeNull();
  });

  it("when the preview failed, Pay sends the exact displayed total as expectedTotal", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockRejectedValue(new ApiError("down", 500));
    api.createOrder.mockRejectedValue(new ApiError("stop", 400));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await screen.findByText(/You can still place the order/);
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(payButton()).toHaveTextContent("₹999.00");
    await user.click(payButton());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalled());
    expect(api.createOrder.mock.calls[0][0].expectedTotal).toBe(999);
  });

  it("a 422 invalid_order_total on create is handled like a rejected preview and recoverable via Remove", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockResolvedValueOnce(previewWith({ discountAmount: "50.00", totalAmount: "899.00" })).mockResolvedValueOnce(noCoupon);
    api.createOrder.mockRejectedValue(new ApiError("Order total is invalid", 422, "invalid_order_total"));
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await waitFor(() => expect(payButton()).toBeEnabled());
    await user.click(payButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/Order total is invalid/);
    expect(screen.queryByText(/You can still place the order/)).toBeNull();
    expect(payButton()).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(screen.queryByText(/Order total is invalid/)).toBeNull();
  });

  it("previewRejected clears when the coupon changes by a background route", async () => {
    const user = userEvent.setup();
    useCartStore.setState({ appliedCoupon: save50 });
    api.previewOrder.mockRejectedValueOnce(new ApiError("Order total is invalid", 422, "invalid_order_total")).mockResolvedValueOnce(noCoupon);
    render(<CheckoutPageClient siteStatus={site} />);
    await toReview(user);
    await screen.findByText(/Order total is invalid/);
    act(() => useCartStore.setState({ appliedCoupon: null }));
    await waitFor(() => expect(payButton()).toBeEnabled());
    expect(screen.queryByText(/Order total is invalid/)).toBeNull();
  });
});
