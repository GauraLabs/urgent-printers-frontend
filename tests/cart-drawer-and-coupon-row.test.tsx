import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CartItem } from "@/types";

const api = vi.hoisted(() => ({ validateCoupon: vi.fn() }));
vi.mock("@/lib/api", () => api);
vi.mock("@/features/site-status/trackConnectivity", () => ({ trackConnectivity: <T,>(p: Promise<T>) => p }));
vi.mock("@/features/cart/CartDrawerItem", () => ({ CartDrawerItem: () => <div>line</div> }));

import { CartDrawer } from "@/features/cart/CartDrawer";
import { CouponRow } from "@/features/cart/CouponRow";
import { useCartStore } from "@/features/cart/store";

const line = (id: string, total = 1000): CartItem => ({
  cartItemId: id, product: { id, slug: id, name: id, images: [], categoryName: "", categorySlug: "" },
  config: { quantity: 50, turnaroundId: "std", turnaroundLabel: "S", turnaroundExtraCost: 0 },
  pricePerUnit: total / 50, totalPrice: total,
} as CartItem);

type Listener = () => void;
function mockViewport(width: number) {
  const listeners = new Set<Listener>();
  let current = width;
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*(\d+)/.exec(query);
    return {
      get matches() { return min ? current >= Number(min[1]) : false; },
      media: query,
      addEventListener: (_: string, l: Listener) => listeners.add(l),
      removeEventListener: (_: string, l: Listener) => listeners.delete(l),
    };
  });
  return (next: number) => { current = next; listeners.forEach((l) => l()); };
}

afterEach(() => {
  // @ts-expect-error jsdom has no matchMedia by default
  delete window.matchMedia;
});

describe("cart drawer", () => {
  beforeEach(() => {
    useCartStore.setState({ items: [line("a")], appliedCoupon: null, unavailableIds: [], rateErrorIds: [], isOpen: true });
  });

  it("has no Checkout link: View Full Cart is the single orange primary action, with coupon-aware text", async () => {
    render(<CartDrawer />);
    const view = await screen.findByRole("link", { name: /View Full Cart/ });
    expect(view).toHaveAttribute("href", "/cart");
    expect(view.className).toContain("bg-brand-orange");
    expect(screen.queryByRole("link", { name: /^Checkout/ })).toBeNull();
    expect(document.querySelector('a[href^="/checkout"]')).toBeNull();
    expect(screen.queryByText(/Shipping and GST calculated at checkout/)).toBeNull();
    expect(screen.getByText("Apply coupons in your cart. Prices include GST.")).toBeInTheDocument();
  });

  it("stays enabled with an unavailable or pending line, so the customer can fix it in the cart", async () => {
    useCartStore.setState({ unavailableIds: ["a"] });
    render(<CartDrawer />);
    const view = await screen.findByRole("link", { name: /View Full Cart/ });
    expect(view).not.toHaveAttribute("aria-disabled", "true");
    expect(view).not.toHaveAttribute("tabindex", "-1");
  });
});

describe("coupon row by breakpoint", () => {
  const row = () => <CouponRow items={[line("a")]} subtotal={1000} discount={0} />;
  beforeEach(() => {
    vi.clearAllMocks();
    useCartStore.setState({ items: [line("a")], appliedCoupon: null });
  });

  it("from 640px it expands in place: no dialog or overlay, a one-line input, Escape returns focus to the row", async () => {
    mockViewport(1280);
    const user = userEvent.setup();
    render(row());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const input = screen.getByLabelText("Coupon code");
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("autocapitalize", "characters");
    expect(input.closest("form")?.querySelector('button[type="submit"]')).toHaveTextContent("Apply");
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("Coupon code")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: /Apply coupon/ })).toHaveFocus());
  });

  it("Cancel collapses inline and returns focus to the row", async () => {
    mockViewport(1280);
    const user = userEvent.setup();
    render(row());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Apply coupon/ })).toHaveFocus());
  });

  it("inline: a rejected code shows its error as an alert under the input and keeps it open", async () => {
    mockViewport(1280);
    const user = userEvent.setup();
    api.validateCoupon.mockRejectedValue(new Error("Coupon has expired"));
    render(row());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "old");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupon has expired");
    expect(screen.getByLabelText("Coupon code")).toBeInTheDocument();
  });

  it.each([[1280, "inline"], [390, "sheet"]])("an open form cannot apply once disabled (%s, %s)", async (width) => {
    mockViewport(width);
    const user = userEvent.setup();
    const { rerender } = render(row());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "save10");
    rerender(<CouponRow items={[line("a")]} subtotal={1000} discount={0} disabled />);
    const apply = screen.getByRole("button", { name: "Apply" });
    expect(apply).toBeDisabled();
    await user.type(screen.getByLabelText("Coupon code"), "{Enter}");
    expect(api.validateCoupon).not.toHaveBeenCalled();
  });

  it("below 640px it is a bottom sheet (dialog)", async () => {
    mockViewport(390);
    const user = userEvent.setup();
    render(row());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("crossing the breakpoint while open keeps the typed code and the open state", async () => {
    const resize = mockViewport(390);
    const user = userEvent.setup();
    render(row());
    await user.click(screen.getByRole("button", { name: /Apply coupon/ }));
    await user.type(screen.getByLabelText("Coupon code"), "save");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    act(() => resize(1280));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("Coupon code")).toHaveValue("SAVE");
    act(() => resize(390));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Coupon code")).toHaveValue("SAVE");
  });

  it("applied state keeps a long code and description inside a narrow column", () => {
    useCartStore.setState({ appliedCoupon: { code: "WELCOMEBACKFESTIVAL20", discountType: "flat", discountValue: 50, discountAmount: 50, description: "A very long coupon description that must be truncated instead of overflowing the summary", message: "" } });
    render(<div style={{ width: 290 }}>{row()}</div>);
    const text = screen.getByText(/applied/);
    expect(text.className).toContain("overflow-wrap:anywhere");
    expect(screen.getByText(/A very long coupon description/).className).toContain("truncate");
    expect(screen.getByRole("button", { name: "Remove coupon WELCOMEBACKFESTIVAL20" })).toBeInTheDocument();
  });
});
