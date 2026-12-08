import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/cart" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { BottomInsetSpacer } from "@/components/layout/BottomInsetSpacer";
import { MainContent } from "@/components/layout/MainContent";
import { CookieConsentBanner } from "@/components/layout/CookieConsentBanner";

afterEach(() => {
  document.documentElement.style.removeProperty("--cookie-banner-h");
  window.localStorage.clear();
});

describe("cart/checkout bottom clearance sits below the footer", () => {
  it("renders a below-lg spacer sized by the bar and banner heights on /cart and /checkout only", () => {
    for (const path of ["/cart", "/checkout"]) {
      nav.pathname = path;
      const { getByTestId, unmount } = render(<BottomInsetSpacer />);
      const spacer = getByTestId("bottom-inset-spacer");
      expect(spacer.style.height).toBe("calc(var(--sticky-cta-h, 0px) + var(--cookie-banner-h, 0px))");
      expect(spacer.className).toContain("lg:hidden");
      unmount();
    }
    for (const path of ["/", "/products/a/b", "/checkout/confirmation/1"]) {
      nav.pathname = path;
      const { queryByTestId, unmount } = render(<BottomInsetSpacer />);
      expect(queryByTestId("bottom-inset-spacer")).toBeNull();
      unmount();
    }
  });

  it("MainContent no longer pads above the footer on /cart, and keeps the other pages' padding", () => {
    nav.pathname = "/cart";
    const cart = render(<MainContent>x</MainContent>);
    expect(cart.container.querySelector("main")?.className).not.toMatch(/(^| )pb-/);
    cart.unmount();
    nav.pathname = "/";
    expect(render(<MainContent>x</MainContent>).container.querySelector("main")?.className).toContain("pb-16");
    nav.pathname = "/products/a/b";
    expect(render(<MainContent>x</MainContent>).container.querySelector("main")?.className).toContain("pb-20");
  });

  it("the cookie banner publishes its height on cart/checkout so the spacer reserves it", () => {
    nav.pathname = "/cart";
    const { unmount } = render(<CookieConsentBanner />);
    expect(document.documentElement.style.getPropertyValue("--cookie-banner-h")).toMatch(/px$/);
    unmount();
    expect(document.documentElement.style.getPropertyValue("--cookie-banner-h")).toBe("");
    nav.pathname = "/";
    render(<CookieConsentBanner />);
    expect(document.documentElement.style.getPropertyValue("--cookie-banner-h")).toBe("");
  });
});
