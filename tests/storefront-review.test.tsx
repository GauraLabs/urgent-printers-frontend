import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { CartItem, Product } from "@/types";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const lookup = vi.hoisted(() => vi.fn());
vi.mock("@/features/cart/rateResolver", () => ({ fetchProductOnce: lookup }));

import { humanizeFieldId, personalisationEntries } from "@/lib/templateFields";
import { pluralize } from "@/lib/utils";
import { PersonalisationDetails } from "@/features/cart/PersonalisationDetails";
import { CartDrawerItem } from "@/features/cart/CartDrawerItem";
import { OrderSummaryEstimate } from "@/features/checkout/OrderSummaryEstimate";
import { ReviewStep } from "@/features/checkout/ReviewStep";
import CartPage from "@/app/cart/page";
import { useCartStore } from "@/features/cart/store";
import { ProductDetailClient } from "@/features/products/ProductDetailClient";
import { PdpStateProvider } from "@/features/products/PdpStateContext";
import { ProductCard } from "@/features/products/ProductCard";
import { mockProducts } from "@/lib/mock-data/products";

const LONG_NAME = "Saurabhvanshikaguptasharmaagarwal";
const item: CartItem = {
  cartItemId: "l1",
  product: { id: "9", slug: "tag", name: "Gift Tag", images: [], categoryName: "Tags", categorySlug: "tags" },
  config: {
    quantity: 50, turnaroundId: "std", turnaroundLabel: "Standard", turnaroundExtraCost: 0,
    templateData: { additional_details: "", couple_name_: LONG_NAME },
  },
  pricePerUnit: 2, totalPrice: 100,
};

beforeEach(() => {
  vi.clearAllMocks();
  lookup.mockResolvedValue({ status: "error" });
  useCartStore.setState({ items: [item], appliedCoupon: null, unavailableIds: [], rateErrorIds: [], isOpen: false, pendingRemovals: [] });
});
afterEach(() => {
  // @ts-expect-error jsdom has no matchMedia by default
  delete window.matchMedia;
});

describe("personalisation labels", () => {
  it("falls back to a readable label from the field id", () => {
    expect(humanizeFieldId("couple_name_")).toBe("Couple Name");
    expect(humanizeFieldId("first_letter_of_groom_and_bride_name")).toBe("First Letter of Groom and Bride Name");
    expect(humanizeFieldId("___")).toBe("Personalisation");
  });
  it("keeps only filled values, in the product's field order with its labels", () => {
    expect(
      personalisationEntries({ b: "two", a: "one", c: "  " }, [{ id: "a", label: "First" }, { id: "b", label: "Second" }])
    ).toEqual([{ id: "a", label: "First", value: "one" }, { id: "b", label: "Second", value: "two" }]);
    expect(personalisationEntries(undefined)).toEqual([]);
  });
  it("uses the product's real label once it loads, and renders markup as text", async () => {
    lookup.mockResolvedValue({ status: "ok", product: { templateFields: [{ id: "n", label: "Couple's Names", type: "text", required: true }] } });
    const { container } = render(<PersonalisationDetails data={{ n: "<b>A & B</b>" }} productSlug="tag" />);
    await screen.findByText("Couple's Names:");
    expect(screen.getByText("<b>A & B</b>")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });
  it("renders nothing, and looks nothing up, when nothing was filled", () => {
    const { container } = render(<PersonalisationDetails data={{ n: "" }} productSlug="tag" />);
    expect(container).toBeEmptyDOMElement();
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("personalisation is shown before payment", () => {
  const expectShown = () => {
    expect(screen.getAllByText("Couple Name:").length).toBeGreaterThan(0);
    expect(screen.getAllByText(LONG_NAME).length).toBeGreaterThan(0);
    expect(screen.queryByText("Additional Details:")).toBeNull();
  };
  it("in the cart drawer line", () => {
    render(<CartDrawerItem item={item} />);
    expectShown();
  });
  it("on the cart page, with how to correct it", async () => {
    render(<CartPage />);
    await screen.findByText(/remove the item and add it again/);
    expectShown();
  });
  it("in the checkout running summary", () => {
    render(<OrderSummaryEstimate items={[item]} coupon={null} />);
    expectShown();
  });
  it("on the checkout review step", () => {
    render(
      <ReviewStep
        items={[item]}
        address={{ label: "Home", fullName: "A", phone: "9000000000", line1: "x", city: "y", state: "z", postalCode: "281001", country: "India" }}
        paymentMethod="online" preview={null} previewLoading={false} previewError={null}
        onPlaceOrder={async () => {}} onBack={() => {}} isPlacing={false}
        ordersHalted={false} haltMessage={null} priceNotice={null}
      />
    );
    expectShown();
    expect(screen.getByRole("link", { name: "cart" })).toHaveAttribute("href", "/cart");
  });
});

const product: Product = {
  ...mockProducts[0],
  name: "Gift Tag",
  customizationMode: "template",
  templateFields: [{ id: "couple_name_", label: "Couple Name", type: "text", required: true }],
};

function viewport(width: number) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => {
    const min = /min-width:\s*(\d+)/.exec(q);
    return { matches: min ? width >= Number(min[1]) : false, media: q, addEventListener() {}, removeEventListener() {} };
  });
}

function renderPdp() {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  render(
    <PdpStateProvider initialTotal={100}>
      <ProductDetailClient product={product} />
    </PdpStateProvider>
  );
  return {
    add: screen.getByRole("button", { name: /Add to Cart/ }),
    name: screen.getByRole("textbox", { name: /Couple Name/ }),
  };
}

describe("product page", () => {
  beforeEach(() => useCartStore.setState({ items: [] }));
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the names before the Add to Cart button, and states prices include GST", () => {
    viewport(390);
    const { add, name } = renderPdp();
    expect(name.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Price includes GST. Shipping calculated at checkout.")).toBeInTheDocument();
  });

  it("focuses the empty required field when adding is blocked", () => {
    viewport(390);
    const { add, name } = renderPdp();
    fireEvent.click(add);
    expect(document.activeElement).toBe(name);
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("announces without a toast where the drawer would be covered", async () => {
    viewport(390);
    const { add, name } = renderPdp();
    fireEvent.change(name, { target: { value: "  Asha & Ravi " } });
    fireEvent.click(add);
    expect(useCartStore.getState().items[0].config.templateData).toEqual({ couple_name_: "Asha & Ravi" });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("cart-announcement")).toHaveTextContent("Gift Tag added to cart"));
    expect(screen.getByTestId("cart-announcement")).toHaveAttribute("aria-live", "polite");
  });

  it("keeps the toast on wide screens and does not announce twice", () => {
    viewport(1366);
    const { add, name } = renderPdp();
    fireEvent.change(name, { target: { value: "Asha" } });
    fireEvent.click(add);
    expect(toast.success).toHaveBeenCalledWith("Gift Tag added to cart", expect.anything());
    expect(screen.getByTestId("cart-announcement")).toBeEmptyDOMElement();
  });
});

describe("ratings and counts", () => {
  const card = (reviewCount: number) => (
    <ProductCard product={{ ...product, reviewCount, averageRating: reviewCount ? 4.5 : 0 }} />
  );
  it("hides the rating on a card with no reviews and keeps it otherwise", () => {
    viewport(390);
    const { container, rerender } = render(card(0));
    expect(within(container).queryByText("(0)")).toBeNull();
    rerender(card(3));
    expect(within(container).getByText("(3)")).toBeInTheDocument();
  });
  it("pluralises counts", () => {
    expect(pluralize(1, "product")).toBe("1 product");
    expect(pluralize(0, "product")).toBe("0 products");
    expect(pluralize(2, "business day")).toBe("2 business days");
  });
});
