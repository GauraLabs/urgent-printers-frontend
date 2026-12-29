import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";
import { isInfrastructureFailure } from "@/lib/api/errorClassification";
import { mapCartItem } from "@/lib/api/cart";
import { mapOrderDetail, mapPreview, isPriceChangedError, getRecentDuplicateInfo, getPreviousPaymentInfo } from "@/lib/api/orders";
import { cartItemOnSale, orderOnSale, previewRepriced } from "./fixtures/mrp-contract";
import type { OrderCard, User } from "@/types";

const api = vi.hoisted(() => ({
  createOrder: vi.fn(), previewOrder: vi.fn(), verifyPayment: vi.fn(), getOrderById: vi.fn(),
  getOrders: vi.fn(), lookupProductBySlug: vi.fn(), cancelOrder: vi.fn(), downloadReceipt: vi.fn(),
}));
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const route = vi.hoisted(() => ({ id: "10" }));
const loadRazorpay = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
const rz = vi.hoisted(() => ({ instances: [] as { opts: { handler: (r: Record<string, string>) => void; modal: { ondismiss: () => void } }; failedListeners: Array<() => void>; closed?: boolean }[] }));

vi.mock("@/lib/api", () => ({ ...api, getOrderOrGone: async (...a: unknown[]) => (await (api.getOrderById as (...x: unknown[]) => unknown)(...a)) ?? null, isPriceChangedError, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getCart: vi.fn(), getSiteStatus: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, useParams: () => ({ id: route.id }) }));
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
import OrderDetailPage from "@/app/account/orders/[id]/page";
import OrdersPage from "@/app/account/orders/page";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";
import { checkTiming } from "@/features/payments/useOrderPayment";
import { clearAllPendingPayments, loadPendingPayment, savePendingPayment } from "@/features/payments/pendingPayment";
import { cartMatchesOrder } from "@/features/payments/cartMatch";
import { formatTimeLeft } from "@/features/payments/PaymentTimeLeft";
import { clearDeviceUserData } from "@/features/auth/clearDeviceUserData";

const site = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };
const siteNoCod = { ...site, cod: { ...site.cod, enabled: false } };
const customer = { id: "u1", firstName: "Asha", lastName: "Rao", phone: "+919876543210", createdAt: "2026-01-01" } as User;
const matching = mapPreview({
  ...previewRepriced,
  pricing: { ...previewRepriced.pricing, totalAmount: "949.00" },
  items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
});
const onlineOrder = (over: Record<string, unknown> = {}) => {
  const base = mapOrderDetail(orderOnSale);
  return { ...base, id: "10", orderNumber: "UP-10", paymentMethod: "online", paymentStatus: "awaiting_payment", payment: { method: "online", status: "awaiting_payment", amount: 949, razorpayOrderId: "order_x", razorpayKeyId: "rzp_test" }, ...over };
};
const paidPayload = { razorpay_order_id: "order_x", razorpay_payment_id: "pay_1", razorpay_signature: "sig" };
const lastRz = () => rz.instances[rz.instances.length - 1];

function installRazorpay() {
  window.Razorpay = class {
    private inst: (typeof rz.instances)[number];
    constructor(opts: (typeof rz.instances)[number]["opts"]) {
      this.inst = { opts, failedListeners: [] };
      rz.instances.push(this.inst);
    }
    on(event: string, cb: () => void) {
      if (event === "payment.failed") this.inst.failedListeners.push(cb);
    }
    open() {}
    close() { this.inst.closed = true; }
  } as unknown as typeof window.Razorpay;
}

async function toPay(user: ReturnType<typeof userEvent.setup>, siteStatus = site) {
  render(<CheckoutPageClient siteStatus={siteStatus} />);
  await user.click(screen.getByText("address-next"));
  await user.click(screen.getByText("payment-next"));
  const btn = await screen.findByRole("button", { name: /Pay/ });
  await waitFor(() => expect(btn).toBeEnabled());
  return btn;
}
const payBtn = () => screen.getByRole("button", { name: /^Pay|Opening Razorpay|Checking payment/ });

beforeEach(() => {
  vi.clearAllMocks();
  rz.instances.length = 0;
  sessionStorage.clear();
  window.history.replaceState(null, "", "/checkout");
  checkTiming.intervalMs = 5;
  checkTiming.windowMs = 80;
  checkTiming.slowIntervalMs = 20;
  loadRazorpay.mockResolvedValue(true);
  installRazorpay();
  useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
  useAuthStore.setState({ token: "tok", user: customer, isAuthenticated: true });
  api.previewOrder.mockResolvedValue(matching);
  api.createOrder.mockResolvedValue(onlineOrder());
  api.getOrderById.mockResolvedValue(onlineOrder());
  api.verifyPayment.mockResolvedValue(undefined);
  api.lookupProductBySlug.mockResolvedValue({ status: "gone" });
});
afterEach(() => {
  delete window.Razorpay;
  checkTiming.intervalMs = 3000;
  checkTiming.windowMs = 120_000;
  checkTiming.slowIntervalMs = 15_000;
});

describe("checkout: window closed unpaid", () => {
  it("shows an inline alert panel with Try again, COD and Edit order; no toast, no My Orders", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    expect(screen.getByRole("button", { name: /Opening Razorpay/ })).toBeDisabled();
    act(() => lastRz().opts.modal.ondismiss());
    const panel = await screen.findByRole("alert");
    expect(panel).toHaveTextContent("Payment not completed");
    expect(panel).toHaveTextContent("Your order is saved, nothing was confirmed. If money was debited, don't pay again — we'll check it.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay with Cash on Delivery" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit order" })).toHaveAttribute("href", "/cart");
    expect(panel).toHaveFocus();
    expect(toast).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(document.body).not.toHaveTextContent(/My Orders/);
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });

  it("Try again reuses the order through the server and opens the window again (one request per tap)", async () => {
    const user = userEvent.setup();
    api.createOrder.mockResolvedValue(onlineOrder({ reused: true }));
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => lastRz().opts.modal.ondismiss());
    await user.dblClick(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(rz.instances).toHaveLength(2));
    expect(api.createOrder).toHaveBeenCalledTimes(2);
    expect(api.createOrder.mock.calls[1][2].idempotencyKey).not.toBe(api.createOrder.mock.calls[0][2].idempotencyKey);
    expect(screen.queryByTestId("payment-failure-panel")).toBeNull();
  });

  it("Pay with Cash on Delivery only selects COD for review; it never places the order", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => lastRz().opts.modal.ondismiss());
    await user.click(await screen.findByRole("button", { name: "Pay with Cash on Delivery" }));
    expect(api.createOrder).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: /Place Order/ })).toBeEnabled();
    expect(screen.queryByTestId("payment-failure-panel")).toBeNull();
  });

  it("offers no COD button when Cash on Delivery is disabled", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user, siteNoCod));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => lastRz().opts.modal.ondismiss());
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Pay with Cash on Delivery" })).toBeNull();
  });
});

describe("checkout: Razorpay's own in-window retry", () => {
  it("payment.failed neither unlocks Pay nor shows the panel; a later success in the same window completes", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    expect(lastRz().failedListeners).toHaveLength(0);
    expect(screen.getByRole("button", { name: /Opening Razorpay/ })).toBeDisabled();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => lastRz().opts.handler(paidPayload));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(api.verifyPayment).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("does not infer anything from the window regaining focus", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => { window.dispatchEvent(new Event("focus")); });
    await new Promise((r) => setTimeout(r, 600));
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Opening Razorpay/ })).toBeDisabled();
  });

  it("a dismiss after success is ignored (no panel, no uncertain state)", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    act(() => lastRz().opts.modal.ondismiss());
    expect(screen.queryByTestId("payment-failure-panel")).toBeNull();
  });
});

describe("checkout: uncertain outcomes persist and resume", () => {
  it("a verify network failure keeps Pay locked, stores the minimum for this user, and clears once paid", async () => {
    const user = userEvent.setup();
    api.verifyPayment.mockRejectedValue(new ApiError("down", 503, "payment_verification_unavailable"));
    api.getOrderById.mockResolvedValue(onlineOrder());
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    expect(await screen.findByText("Checking your payment…")).toBeInTheDocument();
    expect(payBtn()).toBeDisabled();
    expect(loadPendingPayment("u1")).toMatchObject({ orderId: "10", orderNumber: "UP-10", payload: paidPayload });
    api.verifyPayment.mockResolvedValue(undefined);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(loadPendingPayment("u1")).toBeNull();
  });

  it("a reload resumes checking from sessionStorage, without opening Razorpay or creating an order", async () => {
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", payload: paidPayload, startedAt: Date.now() });
    api.verifyPayment.mockRejectedValueOnce(new ApiError("down", 503, "payment_verification_unavailable"));
    render(<CheckoutPageClient siteStatus={site} />);
    expect(await screen.findByText("Checking your payment…")).toBeInTheDocument();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(api.verifyPayment).toHaveBeenCalledWith("10", paidPayload, "tok");
    expect(api.createOrder).not.toHaveBeenCalled();
    expect(rz.instances).toHaveLength(0);
    expect(loadPendingPayment("u1")).toBeNull();
  });

  it("a record is scoped to its user", async () => {
    savePendingPayment("someone-else", { orderId: "99", orderNumber: "UP-99", startedAt: Date.now() });
    render(<CheckoutPageClient siteStatus={site} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Checking your payment…")).toBeNull();
    expect(api.getOrderById).not.toHaveBeenCalled();
  });

  it("an old record resumes straight into 'Still checking'", async () => {
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", startedAt: Date.now() - 10 * 60_000 });
    render(<CheckoutPageClient siteStatus={site} />);
    expect(await screen.findByText("Still checking")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact us" })).toBeInTheDocument();
  });

  it("logout clears every stored pending payment", () => {
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", startedAt: 1 });
    savePendingPayment("u2", { orderId: "11", orderNumber: "UP-11", startedAt: 1 });
    clearDeviceUserData();
    expect(loadPendingPayment("u1")).toBeNull();
    expect(loadPendingPayment("u2")).toBeNull();
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", startedAt: 1 });
    clearAllPendingPayments();
    expect(loadPendingPayment("u1")).toBeNull();
  });
});

describe("checkout: recent_duplicate_order", () => {
  const dup = () => new ApiError("x", 409, "recent_duplicate_order", { error: "recent_duplicate_order", extra: { orderId: "55", orderNumber: "UP-55" } });

  it("parses the order from extra, and the previous-payment codes too", () => {
    expect(getRecentDuplicateInfo(dup())).toEqual({ orderId: "55", orderNumber: "UP-55" });
    expect(getPreviousPaymentInfo(new ApiError("x", 503, "previous_payment_unknown", { extra: { orderId: "7" } }))).toMatchObject({ kind: "unknown", orderId: "7" });
  });

  it("asks 'You already placed this order'; View order goes to it", async () => {
    const user = userEvent.setup();
    api.createOrder.mockRejectedValueOnce(dup());
    await user.click(await toPay(user));
    expect(await screen.findByRole("dialog")).toHaveTextContent("You already placed this order");
    await user.click(screen.getByRole("button", { name: "View order" }));
    expect(nav.push).toHaveBeenCalledWith("/account/orders/55");
    expect(api.createOrder).toHaveBeenCalledTimes(1);
  });

  it("Order again anyway resends with confirmDuplicate", async () => {
    const user = userEvent.setup();
    api.createOrder.mockRejectedValueOnce(dup()).mockResolvedValue(onlineOrder());
    await user.click(await toPay(user));
    await user.click(await screen.findByRole("button", { name: "Order again anyway" }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(api.createOrder.mock.calls[0][0].confirmDuplicate).toBeUndefined();
    expect(api.createOrder.mock.calls[1][0].confirmDuplicate).toBe(true);
    await waitFor(() => expect(rz.instances).toHaveLength(1));
  });
});

describe("order page: repaying", () => {
  const renderPage = async (order = onlineOrder()) => {
    api.getOrderById.mockResolvedValue(order);
    render(<OrderDetailPage />);
    return screen.findByRole("button", { name: /Complete Payment/ });
  };

  it("success goes to the confirmation page and clears a cart that matches this order", async () => {
    const line = useCartStore.getState().items[0];
    const order = onlineOrder({ items: [{ ...mapOrderDetail(orderOnSale).items[0], productId: line.product.id, quantity: line.config.quantity }] });
    const user = userEvent.setup();
    await user.click(await renderPage(order));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("never wipes a different cart", async () => {
    const order = onlineOrder({ items: [{ ...mapOrderDetail(orderOnSale).items[0], productId: "another", quantity: 7 }] });
    const user = userEvent.setup();
    await user.click(await renderPage(order));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(cartMatchesOrder(useCartStore.getState().items, order)).toBe(false);
  });

  it("closing the window shows the inline panel, not a toast; Try again reopens; no window-focus guess", async () => {
    const user = userEvent.setup();
    await user.click(await renderPage());
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => { window.dispatchEvent(new Event("focus")); });
    await new Promise((r) => setTimeout(r, 600));
    expect(toast.error).not.toHaveBeenCalled();
    act(() => lastRz().opts.modal.ondismiss());
    expect(await screen.findByRole("alert")).toHaveTextContent("Payment not completed");
    expect(toast).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(rz.instances).toHaveLength(2));
    expect(document.body).not.toHaveTextContent(/from My Orders|retry anytime/);
  });

  it("an unclear verify result shows the checking state and keeps the button locked", async () => {
    api.verifyPayment.mockRejectedValue(new ApiError("down", 502));
    const user = userEvent.setup();
    await user.click(await renderPage());
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    expect(await screen.findByText("Checking your payment…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Checking payment/ })).toBeDisabled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("a refund answer stays on the order with the server's message, never the confirmation page", async () => {
    api.verifyPayment.mockRejectedValue(new ApiError("Duplicate payment: refunded in full.", 409, "payment_refund_pending"));
    const user = userEvent.setup();
    await user.click(await renderPage());
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Duplicate payment: refunded in full.", expect.objectContaining({ duration: Infinity })));
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("shows the time left from paymentExpiresAt, in no live region", async () => {
    await renderPage(onlineOrder({ paymentExpiresAt: new Date(Date.now() + 24 * 60_000).toISOString() }));
    const text = await screen.findByText(/Pay within 2[34] min/);
    expect(text.closest("[aria-live]")).toBeNull();
    expect(text).not.toHaveAttribute("aria-live");
  });

  it("refetches the order when the time is up", async () => {
    await renderPage(onlineOrder({ paymentExpiresAt: new Date(Date.now() + 1200).toISOString() }));
    const before = api.getOrderById.mock.calls.length;
    await waitFor(() => expect(api.getOrderById.mock.calls.length).toBeGreaterThan(before), { timeout: 4000 });
  });

  it("formats the time left", () => {
    expect(formatTimeLeft(24 * 60_000)).toBe("24 min");
    expect(formatTimeLeft(61 * 60_000)).toBe("1 hr 1 min");
    expect(formatTimeLeft(5_000)).toBe("1 min");
  });
});

describe("My Orders list", () => {
  const card = (over: Partial<OrderCard>): OrderCard => ({
    id: "1", orderNumber: "UP-1", status: "placed", paymentMethod: "online", paymentStatus: "awaiting_payment", totalAmount: 949,
    placedAt: "2026-12-01T10:00:00Z", items: [{ productName: "Cards", thumbnailUrl: null, quantity: 100 }], ...over,
  });

  it("shows a Payment pending badge and a visible Pay now link for an awaiting online order, with no nested links", async () => {
    api.getOrders.mockResolvedValue({ orders: [card({ paymentExpiresAt: new Date(Date.now() + 20 * 60_000).toISOString() })], total: 1 });
    const { container } = render(<OrdersPage />);
    expect(await screen.findByText("Payment pending")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pay now" })).toHaveAttribute("href", "/account/orders/1");
    expect(screen.getByText(/Pay within 2[01] min/)).toBeInTheDocument();
    expect(container.querySelectorAll("a a").length).toBe(0);
    expect(container.querySelectorAll("a button, button a").length).toBe(0);
  });

  it.each([
    ["COD", { paymentMethod: "cod", paymentStatus: "pending" }],
    ["paid", { paymentStatus: "paid" }],
    ["cancelled", { status: "cancelled" as const }],
  ])("has no Pay now for a %s order", async (_n, over) => {
    api.getOrders.mockResolvedValue({ orders: [card(over)], total: 1 });
    render(<OrdersPage />);
    await screen.findByText("UP-1");
    expect(screen.queryByRole("link", { name: "Pay now" })).toBeNull();
    expect(screen.queryByText("Payment pending")).toBeNull();
  });
});

describe("cartMatchesOrder", () => {
  it("matches only the same products and quantities", () => {
    const line = mapCartItem(cartItemOnSale);
    const c = line.config;
    const orderLine = (over: Record<string, unknown> = {}) => ({
      productId: line.product.id, quantity: c.quantity, sizeLabel: c.sizeLabel, paperLabel: c.paperLabel, finishLabel: c.finishLabel,
      sides: c.sides, turnaroundLabel: c.turnaroundLabel, artworkFileKey: c.artworkFileKey, templateData: c.templateData, ...over,
    });
    const order = (over: Record<string, unknown> = {}) => ({ items: [orderLine(over)] }) as never;
    expect(cartMatchesOrder([line], order())).toBe(true);
    expect(cartMatchesOrder([line], order({ quantity: c.quantity + 1 }))).toBe(false);
    expect(cartMatchesOrder([], order())).toBe(false);
  });

  it("is not fooled by the same product and quantity with other options, artwork or template text", () => {
    const line = mapCartItem(cartItemOnSale);
    const c = line.config;
    const base = {
      productId: line.product.id, quantity: c.quantity, sizeLabel: c.sizeLabel, paperLabel: c.paperLabel, finishLabel: c.finishLabel,
      sides: c.sides, turnaroundLabel: c.turnaroundLabel, artworkFileKey: c.artworkFileKey, templateData: c.templateData,
    };
    const order = (over: Record<string, unknown>) => ({ items: [{ ...base, ...over }] }) as never;
    expect(cartMatchesOrder([line], order({ paperLabel: "Some other paper" }))).toBe(false);
    expect(cartMatchesOrder([line], order({ turnaroundLabel: "Express (1 day)" }))).toBe(false);
    expect(cartMatchesOrder([line], order({ artworkFileKey: "uploads/other.pdf" }))).toBe(false);
    expect(cartMatchesOrder([line], order({ templateData: { groom: "Someone Else" } }))).toBe(false);
    // The server's order shows an uploaded file the cart line does not: cannot be compared, so not cleared.
    expect(cartMatchesOrder([{ ...line, config: { ...c, artworkFileKey: undefined } }], order({ artworkFileKey: "uploads/a.pdf" }))).toBe(false);
  });
});

describe("review fixes: unknown, pending and still-checking", () => {
  const pendingErr = () => new ApiError("x", 409, "previous_payment_pending", { extra: { orderId: "78", orderNumber: "UP-78" } });

  it("previous_payment_unknown is not an outage signal; neither is a checkout already in progress", () => {
    expect(isInfrastructureFailure(new ApiError("x", 503, "previous_payment_unknown"))).toBe(false);
    expect(isInfrastructureFailure(new ApiError("x", 503, "checkout_in_progress"))).toBe(false);
    expect(isInfrastructureFailure(new ApiError("x", 503))).toBe(true);
  });

  it("pending with no payload: after the window it offers Try again, which clears the record and goes through POST /orders", async () => {
    const user = userEvent.setup();
    api.createOrder.mockRejectedValueOnce(pendingErr());
    api.getOrderById.mockResolvedValue(onlineOrder({ id: "78", orderNumber: "UP-78", paymentExpiresAt: new Date(Date.now() + 20 * 60_000).toISOString() }));
    await user.click(await toPay(user));
    expect(await screen.findByText("Still checking")).toBeInTheDocument();
    expect(payBtn()).toBeDisabled();
    expect(loadPendingPayment("u1")).not.toBeNull();
    api.createOrder.mockResolvedValueOnce(onlineOrder({ id: "79", orderNumber: "UP-79" }));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(loadPendingPayment("u1")).toBeNull();
    await waitFor(() => expect(rz.instances).toHaveLength(1));
  });

  it("with a verify payload (Razorpay said success) there is no Try again and Pay stays locked", async () => {
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", payload: paidPayload, startedAt: Date.now() - 10 * 60_000 });
    api.verifyPayment.mockRejectedValue(new ApiError("down", 503, "payment_verification_unavailable"));
    render(<CheckoutPageClient siteStatus={site} />);
    expect(await screen.findByText("Still checking")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });

  it("keeps checking quietly after 'Still checking' and settles when the order turns paid", async () => {
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", startedAt: Date.now() - 10 * 60_000 });
    api.getOrderById.mockResolvedValue(onlineOrder());
    render(<CheckoutPageClient siteStatus={site} />);
    await screen.findByText("Still checking");
    await waitFor(() => expect(api.getOrderById.mock.calls.length).toBeGreaterThan(2));
    api.getOrderById.mockResolvedValue(onlineOrder({ paymentStatus: "paid" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(loadPendingPayment("u1")).toBeNull();
  });

  it("a 404, an expired unpaid order and a cancelled order each stop the checking and unlock Pay", async () => {
    for (const reply of ["gone", onlineOrder({ paymentExpiresAt: new Date(Date.now() - 5 * 60_000).toISOString() }), onlineOrder({ status: "cancelled" })]) {
      sessionStorage.clear();
      savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", startedAt: Date.now() - 10 * 60_000 });
      api.getOrderById.mockResolvedValue(reply);
      const { unmount } = render(<CheckoutPageClient siteStatus={site} />);
      await waitFor(() => expect(loadPendingPayment("u1")).toBeNull());
      await waitFor(() => expect(screen.queryByTestId("payment-checking-panel")).toBeNull());
      expect(nav.replace).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("a record older than 24 hours is dropped, not resumed", async () => {
    savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", payload: paidPayload, startedAt: Date.now() - 25 * 3600_000 });
    render(<CheckoutPageClient siteStatus={site} />);
    await new Promise((r) => setTimeout(r, 60));
    expect(screen.queryByTestId("payment-checking-panel")).toBeNull();
    expect(api.verifyPayment).not.toHaveBeenCalled();
    expect(loadPendingPayment("u1")).toBeNull();
  });

  it("a checkout already in progress shows the server's message and keeps Pay usable", async () => {
    const user = userEvent.setup();
    api.createOrder.mockRejectedValueOnce(new ApiError("Another checkout is running. Try again shortly.", 409, "checkout_in_progress"));
    await user.click(await toPay(user));
    expect(await screen.findByText("Another checkout is running. Try again shortly.")).toBeInTheDocument();
    expect(payBtn()).toBeEnabled();
    expect(sessionStorage.length).toBe(0);
  });
});

describe("review fixes: success after dismiss, Try again, refunds", () => {
  it("a success that arrives after the window was reported closed replaces the failure panel with checking and is verified", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => lastRz().opts.modal.ondismiss());
    await screen.findByTestId("payment-failure-panel");
    await act(async () => lastRz().opts.handler(paidPayload));
    expect(screen.queryByTestId("payment-failure-panel")).toBeNull();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(api.verifyPayment).toHaveBeenCalledTimes(1);
  });

  it("a late success while a retry window is open closes that window and settles once", async () => {
    const user = userEvent.setup();
    api.createOrder.mockResolvedValue(onlineOrder({ reused: true }));
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    const first = lastRz();
    act(() => first.opts.modal.ondismiss());
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(rz.instances).toHaveLength(2));
    const second = lastRz();
    await act(async () => first.opts.handler(paidPayload));
    expect(second.closed).toBe(true);
    await act(async () => second.opts.handler({ ...paidPayload, razorpay_payment_id: "pay_2" }));
    act(() => second.opts.modal.ondismiss());
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(api.verifyPayment).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it("Try again looks at the order first: already paid goes to the confirmation without a second order request or window", async () => {
    const user = userEvent.setup();
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => lastRz().opts.modal.ondismiss());
    api.getOrderById.mockResolvedValue(onlineOrder({ paymentStatus: "paid" }));
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/checkout/confirmation/10"));
    expect(api.createOrder).toHaveBeenCalledTimes(1);
    expect(rz.instances).toHaveLength(1);
  });

  it("verify 409 payment_refund_pending with a cancelled refusal shows the server message, never success, keeps the cart", async () => {
    const user = userEvent.setup();
    api.verifyPayment.mockRejectedValue(new ApiError("This order was cancelled. Your payment will be refunded.", 409, "payment_refund_pending", { refusal: "cancelled" }));
    await user.click(await toPay(user));
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    await act(async () => lastRz().opts.handler(paidPayload));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This order was cancelled. Your payment will be refunded.", expect.anything()));
    expect(toast.success).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalledWith("/checkout/confirmation/10");
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("a polled order that is cancelled or refunding is not success, even when marked paid", async () => {
    for (const reply of [onlineOrder({ status: "cancelled", paymentStatus: "paid" }), onlineOrder({ paymentStatus: "refund_pending" })]) {
      vi.clearAllMocks();
      sessionStorage.clear();
      useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
      savePendingPayment("u1", { orderId: "10", orderNumber: "UP-10", startedAt: Date.now() });
      api.getOrderById.mockResolvedValue(reply);
      const { unmount } = render(<CheckoutPageClient siteStatus={site} />);
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(toast.success).not.toHaveBeenCalled();
      expect(nav.replace).not.toHaveBeenCalledWith("/checkout/confirmation/10");
      expect(useCartStore.getState().items).toHaveLength(1);
      unmount();
    }
  });
});

describe("review fixes: duplicate confirmation does not leak", () => {
  const dup = () => new ApiError("x", 409, "recent_duplicate_order", { extra: { orderId: "55", orderNumber: "UP-55" } });

  it("closing the dialog drops the confirmation: the next attempt meets the server's guard again", async () => {
    const user = userEvent.setup();
    api.createOrder.mockRejectedValueOnce(dup());
    await user.click(await toPay(user));
    await screen.findByText("You already placed this order");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("You already placed this order")).toBeNull());
    api.createOrder.mockRejectedValueOnce(dup());
    await user.click(payBtn());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(api.createOrder.mock.calls[1][0].confirmDuplicate).toBeUndefined();
  });

  it("the confirmed attempt carries it, and so does a same-key retry after a lost connection; a later order does not", async () => {
    const user = userEvent.setup();
    api.createOrder.mockRejectedValueOnce(dup());
    await user.click(await toPay(user));
    api.createOrder.mockRejectedValueOnce(new (await import("@/lib/api/client")).NetworkError());
    await user.click(await screen.findByRole("button", { name: "Order again anyway" }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(api.createOrder.mock.calls[1][0].confirmDuplicate).toBe(true);
    await waitFor(() => expect(payBtn()).toBeEnabled());
    await user.click(payBtn());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(3));
    expect(api.createOrder.mock.calls[2][0].confirmDuplicate).toBe(true);
    expect(api.createOrder.mock.calls[2][2].idempotencyKey).toBe(api.createOrder.mock.calls[1][2].idempotencyKey);
    await waitFor(() => expect(rz.instances).toHaveLength(1));
    act(() => lastRz().opts.modal.ondismiss());
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(4));
    expect(api.createOrder.mock.calls[3][0].confirmDuplicate).toBeUndefined();
  });
});

describe("review fixes: expiry gap", () => {
  const card = (over: Partial<OrderCard>): OrderCard => ({
    id: "1", orderNumber: "UP-1", status: "placed", paymentMethod: "online", paymentStatus: "awaiting_payment", totalAmount: 949,
    placedAt: "2026-12-01T10:00:00Z", items: [{ productName: "Cards", thumbnailUrl: null, quantity: 100 }], ...over,
  });

  it("My Orders hides Payment pending and Pay now once the time has passed", async () => {
    api.getOrders.mockResolvedValue({ orders: [card({ paymentExpiresAt: new Date(Date.now() - 60_000).toISOString() })], total: 1 });
    render(<OrdersPage />);
    await screen.findByText("UP-1");
    expect(screen.queryByText("Payment pending")).toBeNull();
    expect(screen.queryByRole("link", { name: "Pay now" })).toBeNull();
  });

  it("My Orders drops them by itself when the time runs out while the page is open", async () => {
    api.getOrders.mockResolvedValue({ orders: [card({ paymentExpiresAt: new Date(Date.now() + 700).toISOString() })], total: 1 });
    render(<OrdersPage />);
    expect(await screen.findByText("Payment pending")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Payment pending")).toBeNull(), { timeout: 3000 });
    expect(screen.queryByRole("link", { name: "Pay now" })).toBeNull();
  });

  it.each([
    ["with payment details", {}],
    ["without payment details", { payment: undefined }],
  ])("the order page %s says the time ended, links to the cart, and never says contact support", async (_n, extra) => {
    api.getOrderById.mockResolvedValue(onlineOrder({ paymentExpiresAt: new Date(Date.now() - 60_000).toISOString(), ...extra }));
    render(<OrderDetailPage />);
    const note = await screen.findByTestId("payment-time-ended");
    expect(note).toHaveTextContent("The payment time for this order has ended");
    expect(note).toHaveTextContent(/will be cancelled/);
    expect(screen.getByRole("link", { name: "Go to your cart" })).toHaveAttribute("href", "/cart");
    expect(screen.queryByRole("button", { name: /Complete Payment/ })).toBeNull();
    expect(document.body).not.toHaveTextContent(/contact support/i);
  });
});
