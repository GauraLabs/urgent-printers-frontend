import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";
import { mapCartItem } from "@/lib/api/cart";
import { mapOrderDetail, mapPreview, isPriceChangedError } from "@/lib/api/orders";
import { cartItemOnSale, orderOnSale, previewRepriced } from "./fixtures/mrp-contract";

const api = vi.hoisted(() => ({ createOrder: vi.fn(), previewOrder: vi.fn(), verifyPayment: vi.fn() }));
const profile = vi.hoisted(() => ({ updateProfile: vi.fn() }));
const replace = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));

vi.mock("@/lib/api", () => ({ ...api, isPriceChangedError, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getCart: vi.fn(), getSiteStatus: vi.fn() }));
vi.mock("@/lib/api/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/api/auth")>()), updateProfile: profile.updateProfile }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/checkout/AddressStep", () => ({
  AddressStep: ({ onNext }: { onNext: (a: unknown) => void }) => (
    <button onClick={() => onNext({ label: "Home", fullName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "IN" })}>address-next</button>
  ),
}));
vi.mock("@/features/checkout/PaymentStep", () => ({
  PaymentStep: ({ onNext }: { onNext: (m: "cod") => void }) => <button onClick={() => onNext("cod")}>payment-next</button>,
}));

import { CheckoutPageClient } from "@/features/checkout/CheckoutPageClient";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";
import type { User } from "@/types";

const matching = mapPreview({
  ...previewRepriced,
  pricing: { ...previewRepriced.pricing, totalAmount: "949.00" },
  items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
});
const status = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };
const phoneOnly = { id: "1", firstName: "Asha", lastName: "Rao", phone: "+919876543210", createdAt: "2026-01-01" } as User;
const NOTE = /couldn't save your email/i;

async function placeOrder(email: string, user: ReturnType<typeof userEvent.setup>) {
  render(<CheckoutPageClient siteStatus={status} />);
  fireEvent.change(await screen.findByLabelText("Email address"), { target: { value: email } });
  await user.click(screen.getByText("address-next"));
  await user.click(screen.getByText("payment-next"));
  const place = await screen.findByRole("button", { name: /Place Order/ });
  await waitFor(() => expect(place).toBeEnabled());
  await user.click(place);
}

describe("checkout saves a typed, unsaved email before creating the order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
    useAuthStore.setState({ user: phoneOnly, token: "tok", isAuthenticated: true });
    api.previewOrder.mockResolvedValue(matching);
    api.createOrder.mockResolvedValue({ ...mapOrderDetail(orderOnSale), id: "10" });
  });
  afterEach(() => vi.useRealTimers());

  it("saves the email first, updates the auth store, then places the order", async () => {
    profile.updateProfile.mockResolvedValue({ ...phoneOnly, email: "a@x.in" });
    await placeOrder(" A@X.in ", userEvent.setup());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1));
    expect(profile.updateProfile).toHaveBeenCalledWith("tok", { email: "a@x.in" });
    expect(profile.updateProfile.mock.invocationCallOrder[0]).toBeLessThan(api.createOrder.mock.invocationCallOrder[0]);
    expect(useAuthStore.getState().user?.email).toBe("a@x.in");
  });

  it("keeps the same email card, with its typed value, on every step", async () => {
    const user = userEvent.setup();
    render(<CheckoutPageClient siteStatus={status} />);
    const input = await screen.findByLabelText("Email address");
    fireEvent.change(input, { target: { value: "typed@x.in" } });
    await user.click(screen.getByText("address-next"));
    expect(screen.getByLabelText("Email address")).toBe(input);
    await user.click(screen.getByText("payment-next"));
    await screen.findByRole("button", { name: /Place Order/ });
    expect(screen.getByLabelText("Email address")).toBe(input);
    expect(input).toHaveValue("typed@x.in");
  });

  it("still places the order when the save fails", async () => {
    profile.updateProfile.mockRejectedValue(new ApiError("in use", 409, "email_in_use"));
    await placeOrder("a@x.in", userEvent.setup());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(NOTE));
    expect(useAuthStore.getState().user?.email).toBeUndefined();
  });

  it.each([["empty", ""], ["invalid", "not-an-email"]])("does not save an %s field", async (_n, value) => {
    await placeOrder(value, userEvent.setup());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1));
    expect(profile.updateProfile).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalledWith(expect.stringMatching(NOTE));
  });

  it("does not wait on a hanging save beyond the timeout", async () => {
    profile.updateProfile.mockReturnValue(new Promise(() => {}));
    const start = Date.now();
    await placeOrder("a@x.in", userEvent.setup());
    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(Date.now() - start).toBeGreaterThanOrEqual(2900);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(NOTE));
  }, 10000);
});
