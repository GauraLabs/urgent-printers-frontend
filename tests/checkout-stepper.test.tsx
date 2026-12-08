import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CheckoutStepper } from "@/features/checkout/CheckoutStepper";

describe("CheckoutStepper", () => {
  it("shows a short and a full label for every step, marks the current one and the finished ones", () => {
    const { container } = render(<CheckoutStepper currentStep={2} />);
    for (const short of ["Address", "Payment", "Review"]) expect(screen.getAllByText(short).length).toBeGreaterThan(0);
    expect(screen.getByText("Delivery Address")).toBeInTheDocument();
    const items = container.querySelectorAll("li");
    expect(items).toHaveLength(3);
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(screen.getByText("(completed)")).toBeInTheDocument();
  });

  it("draws a connector only between steps, anchored at the circles' vertical centre (top-4 of the size-8 circle)", () => {
    const { container } = render(<CheckoutStepper currentStep={1} />);
    const connectors = container.querySelectorAll("[data-step-connector]");
    expect(connectors).toHaveLength(2);
    connectors.forEach((c) => expect(c.className).toContain("top-4"));
    container.querySelectorAll("[data-step-circle]").forEach((c) => expect(c.className).toContain("size-8"));
  });
});
