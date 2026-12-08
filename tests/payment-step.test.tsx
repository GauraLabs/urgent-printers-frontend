import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaymentStep } from "@/features/checkout/PaymentStep";

afterEach(() => {
  // @ts-expect-error jsdom has no matchMedia by default
  delete window.matchMedia;
});

describe("PaymentStep is a plain choice, not a set of payment buttons", () => {
  it("has the new copy, no logos, tiles or chips, and one button that moves on", () => {
    render(<PaymentStep onNext={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "How would you like to pay?" })).toBeInTheDocument();
    expect(screen.getByText(/Nothing is charged yet/)).toBeInTheDocument();
    expect(screen.getByText("UPI, cards, net banking or QR")).toBeInTheDocument();
    expect(screen.getByText("Pay in cash when your order arrives")).toBeInTheDocument();
    expect(screen.getByText(/You'll pick GPay, PhonePe, card, etc\. on the secure Razorpay screen after you tap Pay\./)).toBeInTheDocument();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(document.querySelectorAll("img")).toHaveLength(0);
    for (const gone of ["Net Banking", "QR Code", "more", "UPI Apps", /PCI/]) expect(screen.queryByText(gone)).toBeNull();
    expect(screen.getByRole("button", { name: /Continue to Review/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay\b/ })).toBeNull();
    expect(screen.getByText("Recommended").closest("button")).toBeNull();
  });

  it("is a radiogroup: aria-checked follows the choice and the arrow keys move between enabled options", async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    render(<PaymentStep onNext={onNext} onBack={vi.fn()} />);
    expect(screen.getByRole("radiogroup", { name: "Payment method" })).toBeInTheDocument();
    const online = screen.getByRole("radio", { name: /Pay online/ });
    const cod = screen.getByRole("radio", { name: /Cash on Delivery/ });
    expect(online).toHaveAttribute("aria-checked", "true");
    expect(cod).toHaveAttribute("aria-checked", "false");
    expect(online).toHaveAttribute("tabindex", "0");
    expect(cod).toHaveAttribute("tabindex", "-1");

    online.focus();
    await user.keyboard("{ArrowDown}");
    expect(cod).toHaveAttribute("aria-checked", "true");
    expect(cod).toHaveFocus();
    expect(screen.queryByText(/You'll pick GPay/)).toBeNull();
    await user.keyboard("{ArrowUp}");
    expect(online).toHaveAttribute("aria-checked", "true");
    expect(online).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(cod).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: /Continue to Review/ }));
    expect(onNext).toHaveBeenCalledWith("cod");
  });

  it("a disabled COD shows its reason, cannot be chosen and is skipped by the arrow keys", async () => {
    const user = userEvent.setup();
    render(<PaymentStep cod={{ available: false, reason: "Cash on Delivery is available for orders up to ₹500" }} onNext={vi.fn()} onBack={vi.fn()} />);
    const cod = screen.getByRole("radio", { name: /Cash on Delivery/ });
    expect(cod).toHaveAttribute("aria-disabled", "true");
    expect(cod).toHaveAttribute("aria-checked", "false");
    expect(document.getElementById(cod.getAttribute("aria-describedby")!)).toHaveTextContent("up to ₹500");
    await user.click(cod);
    expect(cod).toHaveAttribute("aria-checked", "false");
    const online = screen.getByRole("radio", { name: /Pay online/ });
    online.focus();
    await user.keyboard("{ArrowDown}");
    expect(online).toHaveAttribute("aria-checked", "true");
  });

  it("below lg the bar's button is the only way on, with the cart total next to it", () => {
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: q.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
    render(<PaymentStep onNext={vi.fn()} onBack={vi.fn()} estimatedTotal={1665} />);
    expect(screen.getAllByRole("button", { name: /Continue to Review/ })).toHaveLength(1);
    expect(screen.getByTestId("sticky-cta-bar")).toHaveTextContent("₹1,665.00");
  });
});
