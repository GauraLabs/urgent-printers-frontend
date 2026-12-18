import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";
import { mapCartItem } from "@/lib/api/cart";
import { mapPreview, isPriceChangedError } from "@/lib/api/orders";
import { cartItemOnSale, previewRepriced } from "./fixtures/mrp-contract";

const api = vi.hoisted(() => ({
  createOrder: vi.fn(),
  previewOrder: vi.fn(),
  getCart: vi.fn(),
}));
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));

vi.mock("@/lib/api", () => ({ ...api, isPriceChangedError, isQuantityLimitError: () => false, isCodUnavailableError: () => false, getSiteStatus: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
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

const preview = mapPreview({
  ...previewRepriced,
  pricing: { ...previewRepriced.pricing, totalAmount: "949.00" },
  items: [{ ...previewRepriced.items[0], pricePerUnit: "9.00", totalPrice: "900.00", mrpPerUnit: "12.00" }],
});
const status = { orders_halted: false, message: null, cod: { enabled: true, min_order_amount: null, max_order_amount: null } };
const body = (error: string, available: number) => ({ error, productId: 1, product_id: 1, product_name: "Cards", available });

async function toReview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText("address-next"));
  await user.click(screen.getByText("payment-next"));
}

describe("checkout stock errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const line = mapCartItem(cartItemOnSale);
    useCartStore.setState({ items: [line], appliedCoupon: null, stockByProduct: {} });
    useAuthStore.setState({ token: "tok" });
    api.getCart.mockResolvedValue([line]);
  });

  it("insufficient_stock on create sends the customer back to the cart with the available count", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockResolvedValue(preview);
    api.createOrder.mockRejectedValue(new ApiError("Only 30 pcs of Cards left", 422, "insufficient_stock", body("insufficient_stock", 30)));
    render(<CheckoutPageClient siteStatus={status} />);
    await toReview(user);
    const place = await screen.findByRole("button", { name: /Place Order/ });
    await waitFor(() => expect(place).toBeEnabled());
    await user.click(place);

    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/cart"));
    expect(toast.error).toHaveBeenCalledWith("Only 30 left of Cards. Please reduce your quantity.", expect.anything());
    expect(useCartStore.getState().stockByProduct["1"]).toEqual({ inStock: true, available: 30 });
  });

  it("product_out_of_stock on preview sends the customer back to the cart", async () => {
    const user = userEvent.setup();
    api.previewOrder.mockRejectedValue(new ApiError("Cards is out of stock", 422, "product_out_of_stock", body("product_out_of_stock", 0)));
    render(<CheckoutPageClient siteStatus={status} />);
    await toReview(user);

    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/cart"));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("out of stock"), expect.anything());
    expect(useCartStore.getState().stockByProduct["1"]).toEqual({ inStock: false, available: 0 });
    expect(api.createOrder).not.toHaveBeenCalled();
  });

  it("a cart already known to be out of stock is redirected before any order call", async () => {
    useCartStore.setState({ stockByProduct: { "1": { inStock: false, available: 0 } } });
    render(<CheckoutPageClient siteStatus={status} />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/cart"));
    expect(api.createOrder).not.toHaveBeenCalled();
  });
});
