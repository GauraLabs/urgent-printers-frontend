import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mapCartItem } from "@/lib/api/cart";
import { mapPreview, isPriceChangedError } from "@/lib/api/orders";
import { cartItemOnSale, previewRepriced } from "./fixtures/mrp-contract";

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

const LABEL = /Send me order updates from Urgent Printers on WhatsApp/;

async function toReview() {
  const user = userEvent.setup();
  render(<CheckoutPageClient siteStatus={status} />);
  await user.click(await screen.findByText("address-next"));
  await user.click(screen.getByText("payment-next"));
  await screen.findByRole("button", { name: /Place Order/ });
}

describe("checkout WhatsApp consent offer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCartStore.setState({ items: [mapCartItem(cartItemOnSale)], appliedCoupon: null });
    api.previewOrder.mockResolvedValue(matching);
  });

  it("offers consent naming the business to a phone user who never decided", async () => {
    useAuthStore.setState({ user: { ...phoneOnly, whatsappOptIn: false, whatsappOptedOutAt: null }, token: "tok", isAuthenticated: true });
    await toReview();
    expect(screen.getByText(LABEL)).toBeInTheDocument();
  });

  it("does not re-offer to a customer who opted out", async () => {
    useAuthStore.setState({ user: { ...phoneOnly, whatsappOptIn: false, whatsappOptedOutAt: "2026-02-01T00:00:00Z" }, token: "tok", isAuthenticated: true });
    await toReview();
    expect(screen.queryByText(LABEL)).not.toBeInTheDocument();
  });

  it("does not offer when already opted in", async () => {
    useAuthStore.setState({ user: { ...phoneOnly, whatsappOptIn: true, whatsappOptedOutAt: null }, token: "tok", isAuthenticated: true });
    await toReview();
    expect(screen.queryByText(LABEL)).not.toBeInTheDocument();
  });
});
