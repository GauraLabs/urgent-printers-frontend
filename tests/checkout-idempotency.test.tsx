import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, NetworkError, ResponseHandlingError } from "@/lib/api/client";
import { mapCartItem } from "@/lib/api/cart";
import { mapOrderDetail, mapPreview, isPriceChangedError } from "@/lib/api/orders";
import { cartItemOnSale, orderOnSale, previewRepriced } from "./fixtures/mrp-contract";

const api = vi.hoisted(() => ({
  createOrder: vi.fn(),
  previewOrder: vi.fn(),
  verifyPayment: vi.fn(),
  getOrderById: vi.fn(),
}));
const replace = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));

vi.mock("@/lib/api", () => ({ ...api, getOrderOrGone: async (...a: unknown[]) => (await (api.getOrderById as (...x: unknown[]) => unknown)(...a)) ?? null, isPriceChangedError, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getCart: vi.fn(), getSiteStatus: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/checkout/AddressStep", () => ({
  AddressStep: ({ onNext }: { onNext: (a: unknown) => void }) => (
    <button onClick={() => onNext({ label: "Home", fullName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "IN" })}>
      address-next
    </button>
  ),
}));
vi.mock("@/features/checkout/PaymentStep", () => ({
  PaymentStep: ({ onNext }: { onNext: (m: "cod") => void }) => <button onClick={() => onNext("cod")}>payment-next</button>,
}));

import { CheckoutPageClient } from "@/features/checkout/CheckoutPageClient";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";

const orderLineFor = (l: ReturnType<typeof useCartStore.getState>["items"][number]) => ({
  productId: l.product.id, quantity: l.config.quantity, sizeLabel: l.config.sizeLabel, paperLabel: l.config.paperLabel,
  finishLabel: l.config.finishLabel, sides: l.config.sides, turnaroundLabel: l.config.turnaroundLabel,
  artworkFileKey: l.config.artworkFileKey, templateData: l.config.templateData,
});
const matching = mapPreview({
  ...previewRepriced,
  pricing: { ...previewRepriced.pricing, totalAmount: "949.00" },
  items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
});
const repriced = mapPreview({ ...previewRepriced, pricing: { ...previewRepriced.pricing, totalAmount: "1100.00" } });
const status = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };
const keyOf = (call: number): string | undefined => api.createOrder.mock.calls[call][2]?.idempotencyKey;

async function reachReview(user: ReturnType<typeof userEvent.setup>) {
  render(<CheckoutPageClient siteStatus={status} />);
  await user.click(screen.getByText("address-next"));
  await user.click(screen.getByText("payment-next"));
  const place = await screen.findByRole("button", { name: /Place Order/ });
  await waitFor(() => expect(place).toBeEnabled());
  return place;
}

describe("checkout Idempotency-Key", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
    useAuthStore.setState({ token: "tok" });
  });

  it("reuses the key when retrying the same body after a lost connection", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new NetworkError("Failed to fetch"))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    const place = await reachReview(user);
    await user.click(place);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Connection lost.*try again.*won't be charged twice/), expect.anything())
    );
    expect(replace).not.toHaveBeenCalled();

    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(0)).toMatch(/^[0-9a-f-]{36}$/);
    expect(keyOf(1)).toBe(keyOf(0));
    await waitFor(() => expect(replace).toHaveBeenCalled());
  });

  it("409 idempotency_request_in_progress: own message, button stays disabled for the cooldown, same key after", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new ApiError("in progress", 409, "idempotency_request_in_progress"))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    await user.click(await reachReview(user));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/still being processed — please wait/), expect.anything())
    );
    expect(screen.getByRole("button", { name: /Place Order|Placing/ })).toBeDisabled();
    await new Promise((r) => setTimeout(r, 1800));
    expect(screen.getByRole("button", { name: /Place Order|Placing/ })).toBeDisabled();
    const again = await screen.findByRole("button", { name: /Place Order/ }, { timeout: 6000 });
    await waitFor(() => expect(again).toBeEnabled());
    await user.click(again);
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
    await waitFor(() => expect(replace).toHaveBeenCalled());
  }, 12000);

  it("a mapping failure after a 2xx is not 'connection lost': says the same order can be retried, and keeps the key", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new ResponseHandlingError("bad shape", new TypeError("x is undefined")))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    await user.click(await reachReview(user));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/same order, so you won't be charged twice/),
        expect.not.objectContaining({ action: expect.anything() })
      )
    );
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/Connection lost/), expect.anything());
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it("keeps the key for 429 but resets it for 422", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new ApiError("slow down", 429))
      .mockRejectedValueOnce(new ApiError("bad", 422))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    await user.click(await reachReview(user));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1));
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("bad"));
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(3));
    expect(keyOf(2)).not.toBe(keyOf(1));
  });

  it("previous_payment_completed goes to that order's confirmation and clears a cart that matches it", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    const cartLine = useCartStore.getState().items[0];
    api.getOrderById.mockResolvedValue({ items: [orderLineFor(cartLine)], paymentStatus: "paid" });
    api.createOrder.mockRejectedValueOnce(
      new ApiError("x", 409, "previous_payment_completed", { error: "previous_payment_completed", detail: { order_id: "77", order_number: "UP-77" } })
    );
    await user.click(await reachReview(user));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout/confirmation/77"));
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("previous_payment_completed leaves a different cart alone", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.getOrderById.mockResolvedValue({ items: [{ productId: "other", quantity: 5 }], paymentStatus: "paid" });
    api.createOrder.mockRejectedValueOnce(
      new ApiError("x", 409, "previous_payment_completed", { error: "previous_payment_completed", extra: { orderId: "77", orderNumber: "UP-77" } })
    );
    await user.click(await reachReview(user));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout/confirmation/77"));
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("previous_payment_unknown shows an inline note, creates nothing, never locks Pay, and is not a degraded-site signal", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder.mockRejectedValueOnce(new ApiError("x", 503, "previous_payment_unknown", { error: "previous_payment_unknown", extra: { orderId: "78", orderNumber: "UP-78" } }));
    await user.click(await reachReview(user));
    expect(await screen.findByText("We couldn't check your earlier payment. Please try again in a moment.")).toBeInTheDocument();
    expect(api.getOrderById).not.toHaveBeenCalled();
    expect(screen.queryByText("Checking your payment…")).toBeNull();
    expect(screen.getByRole("button", { name: /Place Order/ })).toBeEnabled();
    expect(sessionStorage.length).toBe(0);
    expect(screen.queryByText(/My Orders/)).toBeNull();
  });

  it.each([
    ["previous_payment_pending", 409],
  ])("%s shows 'Checking your payment…', keeps Pay locked and the cart, and never points at My Orders", async (code, httpStatus) => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.getOrderById.mockResolvedValue({ paymentStatus: "pending", status: "placed" });
    api.createOrder.mockRejectedValueOnce(new ApiError("x", httpStatus, code, { error: code, extra: { orderId: "78", orderNumber: "UP-78" } }));
    await user.click(await reachReview(user));
    expect(await screen.findByText("Checking your payment…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Checking payment/ })).toBeDisabled();
    expect(replace).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(api.createOrder).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/My Orders/)).toBeNull();
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/My Orders/), expect.anything());
  });

  it("a double tap sends one create request", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder.mockImplementation(() => new Promise(() => {}));
    const place = await reachReview(user);
    await user.dblClick(place);
    expect(api.createOrder).toHaveBeenCalledTimes(1);
  });

  it("keeps the key after a 5xx, whose outcome is unknown", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new ApiError("Bad gateway", 502))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    await user.click(await reachReview(user));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Bad gateway"));
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it("mints a new key after a definitive 4xx", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new ApiError("nope", 400))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    await user.click(await reachReview(user));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("nope"));
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it("mints a new key when the body changes after a price_changed re-preview", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValueOnce(matching).mockResolvedValueOnce(repriced);
    api.createOrder
      .mockRejectedValueOnce(new NetworkError("Failed to fetch"))
      .mockRejectedValueOnce(new ApiError("Prices have changed", 409, "price_changed"))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });

    const place = await reachReview(user);
    await user.click(place);
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1));
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));

    await waitFor(() => expect(api.previewOrder).toHaveBeenCalledTimes(2));
    const again = await screen.findByRole("button", { name: /Place Order/ });
    await waitFor(() => expect(again).toHaveTextContent("₹1,100.00"));
    await user.click(again);
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(3));
    expect(api.createOrder.mock.calls[2][0].expectedTotal).toBe(1100);
    expect(keyOf(2)).not.toBe(keyOf(1));
  });

  it("a non-JSON 2xx on create (captive portal) is 'connection lost' and keeps the key", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder
      .mockRejectedValueOnce(new NetworkError("Unexpected non-JSON response"))
      .mockResolvedValueOnce({ ...mapOrderDetail(orderOnSale), id: "10" });
    await user.click(await reachReview(user));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Connection lost/), expect.anything()));
    await user.click(await screen.findByRole("button", { name: /Place Order/ }));
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it("a personalisation 422 on create sets the review notice too", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(matching);
    const pid = useCartStore.getState().items[0].product.id;
    api.createOrder.mockRejectedValueOnce(
      new ApiError("Please fill in: Your name", 422, "personalisation_required", { error: "personalisation_required", product_id: String(pid), fields: [] })
    );
    await user.click(await reachReview(user));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Please fill in: Your name");
    expect(screen.getByRole("button", { name: /Place Order/ })).toBeDisabled();
  });

  it("a personalisation 422 on preview shows on the review step with a link, and blocks paying", async () => {
    const user = userEvent.setup();
    const pid = useCartStore.getState().items[0].product.id;
    api.previewOrder.mockRejectedValue(
      new ApiError("Please fill in: Your name", 422, "personalisation_required", {
        error: "personalisation_required", fields: [{ id: "your_name", label: "Your name" }], product_id: String(pid),
      })
    );
    render(<CheckoutPageClient siteStatus={status} />);
    await user.click(screen.getByText("address-next"));
    await user.click(screen.getByText("payment-next"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Please fill in: Your name");
    expect(screen.getByRole("link", { name: "View product" }).getAttribute("href")).toMatch(/^\/products\//);
    expect(screen.getByRole("link", { name: "Go to cart" }).getAttribute("href")).toBe("/cart");
    expect(alert.textContent).toContain("Remove this item from your cart and add it again");
    expect(screen.getByRole("button", { name: /Place Order/ })).toBeDisabled();
    api.previewOrder.mockResolvedValue(matching);
    await user.click(screen.getByRole("button", { name: /Re-check/ }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: /Place Order/ })).toBeEnabled());
    expect(screen.queryByText(/Could not confirm pricing/)).toBeNull();
  });
});
