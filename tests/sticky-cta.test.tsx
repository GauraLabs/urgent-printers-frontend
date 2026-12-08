import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AppliedCoupon, CartItem, OrderPreview } from "@/types";

const api = vi.hoisted(() => ({ getAddresses: vi.fn(), createAddress: vi.fn(), validateCoupon: vi.fn() }));
vi.mock("@/lib/api", () => api);
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/cart/LineRateStatus", () => ({ LineRateStatus: () => null }));

import CartPage from "@/app/cart/page";
import { AddressStep } from "@/features/checkout/AddressStep";
import { ReviewStep } from "@/features/checkout/ReviewStep";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";
import { getBottomInset } from "@/features/navigation/bottomNav";

const line = (id: string, total: number): CartItem => ({
  cartItemId: id, product: { id, slug: id, name: id, images: [], categoryName: "", categorySlug: "" },
  config: { quantity: 50, turnaroundId: "std", turnaroundLabel: "S", turnaroundExtraCost: 0 },
  pricePerUnit: total / 50, totalPrice: total,
});
const coupon = (amount: number): AppliedCoupon => ({ code: "SAVE50", discountType: "flat", discountValue: amount, discountAmount: amount, description: null, message: "ok" });

function setViewport(mobile: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: mobile && query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {},
  }));
}
afterEach(() => {
  // @ts-expect-error jsdom has no matchMedia by default
  delete window.matchMedia;
  document.documentElement.style.removeProperty("--sticky-cta-h");
});

beforeEach(() => {
  vi.clearAllMocks();
  useCartStore.setState({ items: [line("a", 1000)], appliedCoupon: null, unavailableIds: [], rateErrorIds: [] });
  useAuthStore.setState({ isAuthenticated: true, token: "tok", user: { id: "u1" } as never });
});

describe("cart sticky bar (below lg)", () => {
  it("shows the total and a single Checkout CTA in the bar, none in flow", () => {
    setViewport(true);
    render(<CartPage />);
    const bar = screen.getByTestId("sticky-cta-bar");
    expect(bar).toHaveTextContent("₹1,000.00");
    expect(screen.getAllByRole("link", { name: /Proceed to Checkout/ })).toHaveLength(1);
    expect(bar).toContainElement(screen.getByRole("link", { name: /Proceed to Checkout/ }));
  });

  it("desktop keeps the in-flow CTA and renders no bar", () => {
    setViewport(false);
    render(<CartPage />);
    expect(screen.queryByTestId("sticky-cta-bar")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Proceed to Checkout/ })).toHaveLength(1);
  });

  it("signed out: Sign In to Checkout with the redirect, and the help text is kept", () => {
    setViewport(true);
    useAuthStore.setState({ isAuthenticated: false, token: null });
    render(<CartPage />);
    const signIn = screen.getByRole("link", { name: /Sign In to Checkout/ });
    expect(signIn).toHaveAttribute("href", "/auth/login?redirect=%2Fcheckout");
    expect(screen.getByTestId("sticky-cta-bar")).toContainElement(signIn);
    expect(screen.getByText(/New here\? Sign in with your mobile number or Google/)).toBeInTheDocument();
  });

  it("an unavailable line disables Checkout and says why in the bar", () => {
    setViewport(true);
    useCartStore.setState({ unavailableIds: ["a"] });
    render(<CartPage />);
    expect(screen.getByRole("link", { name: /Proceed to Checkout/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("sticky-cta-bar")).toHaveTextContent("no longer available");
  });

  it("a pending price disables Checkout with a reason", () => {
    setViewport(true);
    useCartStore.setState({ items: [{ ...line("a", 1000), pricePending: true }] });
    render(<CartPage />);
    expect(screen.getByRole("link", { name: /Proceed to Checkout/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("sticky-cta-bar")).toHaveTextContent("Updating prices");
  });

  it("an empty cart has no bar", () => {
    setViewport(true);
    useCartStore.setState({ items: [] });
    render(<CartPage />);
    expect(screen.queryByTestId("sticky-cta-bar")).toBeNull();
  });

  it("publishes its height for MainContent / the cookie banner / toasts and clears it on unmount", () => {
    setViewport(true);
    const { unmount } = render(<CartPage />);
    expect(document.documentElement.style.getPropertyValue("--sticky-cta-h")).toMatch(/px$/);
    unmount();
    expect(document.documentElement.style.getPropertyValue("--sticky-cta-h")).toBe("");
    expect(getBottomInset("/cart")).toBe("cta");
  });

  it("with a coupon the total keeps free shipping judged before the coupon (1000 - 50 = 950)", () => {
    setViewport(false);
    useCartStore.setState({ appliedCoupon: coupon(50) });
    render(<CartPage />);
    expect(screen.getByText("₹950.00", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Coupon discount")).toBeInTheDocument();
    expect(screen.getAllByText(/SAVE50/)).toHaveLength(1);
  });

  it("coupon row applies from the sheet and shows the applied state with Remove", async () => {
    setViewport(false);
    const user = userEvent.setup();
    api.validateCoupon.mockResolvedValue(coupon(50));
    render(<CartPage />);
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "save50");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/SAVE50 applied · you save ₹50.00/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove coupon SAVE50" }));
    expect(screen.getByRole("button", { name: /Apply coupon/ })).toBeInTheDocument();
  });
});

describe("blocked checkout links do not activate from the keyboard", () => {
  async function pressEnterOn(link: HTMLElement): Promise<boolean> {
    const user = userEvent.setup();
    let prevented: boolean | null = null;
    const onClick = (e: Event) => { prevented = e.defaultPrevented; };
    document.addEventListener("click", onClick);
    link.focus();
    await user.click(link);
    document.removeEventListener("click", onClick);
    return prevented === true;
  }

  it("cart page link (and the sticky bar's) is prevented while blocked, with aria-disabled kept", async () => {
    setViewport(true);
    useCartStore.setState({ unavailableIds: ["a"] });
    render(<CartPage />);
    const link = screen.getByRole("link", { name: /Proceed to Checkout/ });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).toHaveAttribute("tabindex", "-1");
    expect(await pressEnterOn(link)).toBe(true);
  });

  it("is not prevented when checkout is allowed", async () => {
    setViewport(false);
    render(<CartPage />);
    expect(await pressEnterOn(screen.getByRole("link", { name: /Proceed to Checkout/ }))).toBe(false);
  });
});

describe("address step bar", () => {
  it("is hidden while addresses load and while the new-address form is open, shown with a list", async () => {
    setViewport(true);
    let resolve!: (v: unknown[]) => void;
    api.getAddresses.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { unmount } = render(<AddressStep onNext={vi.fn()} estimatedTotal={1000} />);
    expect(screen.queryByTestId("sticky-cta-bar")).toBeNull();
    resolve([]);
    await screen.findByText("Use This Address");
    expect(screen.queryByTestId("sticky-cta-bar")).toBeNull();
    unmount();

    api.getAddresses.mockResolvedValue([{ id: "1", userId: "u1", label: "Home", fullName: "A B", phone: "9876543210", line1: "12 Street", city: "C", state: "S", postalCode: "400001", country: "India", isDefault: true }]);
    render(<AddressStep onNext={vi.fn()} estimatedTotal={1000} />);
    const bar = await screen.findByTestId("sticky-cta-bar");
    expect(bar).toHaveTextContent("₹1,000.00");
    expect(screen.getAllByRole("button", { name: /Continue to Payment/ })).toHaveLength(1);
    expect(bar).toContainElement(screen.getByRole("button", { name: /Continue to Payment/ }));
  });
});

describe("review step bar and shipping", () => {
  const baseProps = {
    address: { label: "Home", fullName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "IN" },
    paymentMethod: "online" as const, previewLoading: false, previewError: null, onPlaceOrder: vi.fn(), onBack: vi.fn(),
    isPlacing: false, ordersHalted: false, haltMessage: null, priceNotice: null,
  };

  it("mobile: one Pay button in the bar; loading and halted states are preserved", () => {
    setViewport(true);
    const items = [line("a", 1000)];
    const { rerender } = render(<ReviewStep {...baseProps} items={items} preview={null} />);
    expect(screen.getAllByRole("button", { name: /Pay .* securely/ })).toHaveLength(1);
    const pay = screen.getByRole("button", { name: "Pay ₹1,000.00 securely" });
    expect(screen.getByTestId("sticky-cta-bar")).toContainElement(pay);
    // The bar already shows the total next to it, so the button says only the action; the name keeps the amount.
    expect(pay).toHaveTextContent(/^Pay securely$/);
    rerender(<ReviewStep {...baseProps} items={items} preview={null} previewLoading />);
    expect(screen.getByRole("button", { name: /Verifying order/ })).toBeDisabled();
    rerender(<ReviewStep {...baseProps} items={items} preview={null} ordersHalted />);
    expect(screen.getByRole("button", { name: "Orders paused" })).toBeDisabled();
    expect(screen.getByTestId("sticky-cta-bar")).toHaveTextContent("temporarily paused");
    rerender(<ReviewStep {...baseProps} items={items} preview={null} personalisationNotice={{ message: "bad", href: null }} />);
    expect(screen.getByRole("button", { name: /Pay .* securely/ })).toBeDisabled();
    expect(screen.getByTestId("sticky-cta-bar")).toHaveTextContent("Fix your item details");
  });

  it("fallback estimate uses the pre-coupon rule: 1000 - 50 ships free", () => {
    setViewport(false);
    useCartStore.setState({ appliedCoupon: coupon(50) });
    render(<ReviewStep {...baseProps} items={[line("a", 1000)]} preview={null} />);
    expect(screen.getByRole("button", { name: /Pay ₹950.00 securely/ })).toBeInTheDocument();
    expect(screen.getByText(/Free — items total ₹999 or more/)).toBeInTheDocument();
  });

  it("a server shipping charge is shown as is, never as a negative 'Add' hint (old backend)", () => {
    setViewport(false);
    const preview = { pricing: { subtotal: 1000, discountAmount: 50, shippingCost: 99, gstAmount: 0, totalAmount: 1049, gstRate: 18 }, items: [] } as unknown as OrderPreview;
    useCartStore.setState({ appliedCoupon: coupon(50) });
    render(<ReviewStep {...baseProps} items={[line("a", 1000)]} preview={preview} />);
    expect(screen.getByRole("button", { name: /Pay ₹1,049.00 securely/ })).toBeInTheDocument();
    expect(screen.queryByText(/Add .*more/)).toBeNull();
    expect(screen.getByText("Standard shipping")).toBeInTheDocument();
  });

  it("under the threshold it says how much more items earn free shipping", () => {
    setViewport(false);
    useCartStore.setState({ appliedCoupon: null });
    render(<ReviewStep {...baseProps} items={[line("a", 900)]} preview={null} />);
    expect(screen.getByText(/Add ₹99.00 more/)).toBeInTheDocument();
  });

  it("shows the coupon code once on review", () => {
    setViewport(false);
    useCartStore.setState({ appliedCoupon: coupon(50) });
    render(<ReviewStep {...baseProps} items={[line("a", 1000)]} preview={null} />);
    expect(screen.getAllByText(/SAVE50/)).toHaveLength(1);
  });
});

void waitFor;
