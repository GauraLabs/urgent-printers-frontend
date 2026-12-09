import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/app/policies/cookies/CookiePreferencesManager", () => ({ CookiePreferencesManager: () => <div /> }));

import ReturnsPage, { metadata as returnsMeta } from "@/app/policies/returns/page";
import ShippingPage, { metadata as shippingMeta } from "@/app/policies/shipping/page";
import TermsPage from "@/app/policies/terms/page";
import PrivacyPage from "@/app/policies/privacy/page";
import CookiesPage from "@/app/policies/cookies/page";
import ArtworkPage from "@/app/policies/artwork-guidelines/page";
import { GRIEVANCE_OFFICER, CONTACT_PHONE_HREF, SUPPORT_EMAIL } from "@/lib/seo/site";
import { PAYMENT_WINDOW_MINUTES, POLICIES_LAST_UPDATED, REFUND_START_BUSINESS_DAYS, BANK_REFUND_BUSINESS_DAYS } from "@/lib/constants/shipping";

const pages = { returns: ReturnsPage, shipping: ShippingPage, terms: TermsPage, privacy: PrivacyPage, cookies: CookiesPage, artwork: ArtworkPage };
const text = (C: () => React.ReactElement) => render(<C />).container.textContent ?? "";

describe("policy pages", () => {
  it.each(Object.entries(pages))("%s says Last updated: December 2026", (_n, C) => {
    expect(POLICIES_LAST_UPDATED).toBe("December 2026");
    expect(text(C)).toContain("Last updated: December 2026");
  });

  it("no page promises things the shop does not do", () => {
    const all = Object.values(pages).map(text).join("\n");
    for (const banned of [/rush/i, /overnight/i, /delhivery/i, /blue\s?dart/i, /dtdc/i, /payu/i, /\bsms\b/i, /30 days/i, /GST at the applicable rate will be added/i]) {
      expect(all, String(banned)).not.toMatch(banned);
    }
  });

  it("shipping: one ₹99 option, free from ₹999, email and WhatsApp tracking", () => {
    const t = text(ShippingPage);
    expect(t).toContain("one delivery option");
    expect(t).toContain("₹99");
    expect(t).toContain("₹999");
    expect(t).toMatch(/email, and by WhatsApp if you chose/);
    expect(shippingMeta.description).not.toMatch(/rush|overnight/i);
  });

  it("returns: the agreed terms, return logistics, refund timings and 30-minute window", () => {
    const t = text(ReturnsPage);
    expect(t).toContain("within 7 days of delivery");
    expect(t).toContain("Order Placed");
    expect(t).toContain("Confirmed");
    expect(t).toContain("50% refund");
    expect(t).toContain("no refund");
    expect(t).toContain(`${PAYMENT_WINDOW_MINUTES} minutes`);
    expect(t).toContain(`${REFUND_START_BUSINESS_DAYS.min}–${REFUND_START_BUSINESS_DAYS.max} business days`);
    expect(t).toContain(`${BANK_REFUND_BUSINESS_DAYS.min}–${BANK_REFUND_BUSINESS_DAYS.max} business days`);
    expect(t).toContain("original payment method");
    expect(t).toContain("bank transfer or UPI");
    expect(t).toContain("We usually decide from the photos within 2 business days");
    expect(t).toContain("Usually nothing needs to be sent back");
    expect(t).toContain("does not wait for a return");
    expect(t).toContain("we arrange a free pickup from your address through our courier partner, at our cost");
    expect(t).toContain("no return label or packaging charge");
    expect(t).toContain("keep the item until we confirm whether we need it");
    expect(t).toContain("dispatched within the product's usual production time, with no extra delivery charge");
    expect(t).toContain("Change of mind: not accepted");
    expect(t).toContain("This applies to quality refunds and cancellations alike");
    expect(t).toContain("Arvind Sharma");
    expect(returnsMeta.description).toBeTruthy();
    const { container } = render(<ReturnsPage />);
    expect(container.querySelector(`a[href="${CONTACT_PHONE_HREF}"]`)).not.toBeNull();
    expect(container.querySelector(`a[href="mailto:${SUPPORT_EMAIL}"]`)).not.toBeNull();
  });

  it("terms: GST included, confirmation rule, payment window, and a complete Grievance Officer section", () => {
    const { container } = render(<TermsPage />);
    const t = container.textContent ?? "";
    expect(t).toContain("include GST");
    expect(t).toContain("confirmed once your payment succeeds");
    expect(t).toContain("Cash on Delivery order is confirmed when you place it");
    expect(t).toContain(`${PAYMENT_WINDOW_MINUTES} minutes`);
    const section = container.querySelector("#grievance-officer");
    expect(section?.textContent).toBe("Grievance Officer");
    for (const part of [GRIEVANCE_OFFICER.name, GRIEVANCE_OFFICER.phone, GRIEVANCE_OFFICER.email, "Kotwali Rd", "within 48 hours", "within one month", "Consumer Protection (E-Commerce) Rules, 2020"]) {
      expect(t).toContain(part);
    }
    expect(container.querySelector(`a[href="${GRIEVANCE_OFFICER.phoneHref}"]`)).not.toBeNull();
  });

  it("privacy: Razorpay only, the real processors, and an honest artwork-retention statement", () => {
    const t = text(PrivacyPage);
    for (const name of ["Razorpay", "Meta (WhatsApp)", "Google Firebase", "Microsoft Clarity", "email delivery provider"]) expect(t).toContain(name);
    expect(t).toContain("only if you opt in");
    expect(t).toContain("only if you accept analytics cookies");
    expect(t).toContain("kept for as long as we need them for your order and for reorders");
    expect(t).toContain("privacy@urgentprinters.com");
    expect(t).toContain("Information Technology Act, 2000");
    expect(t).toContain("Digital Personal Data Protection Act, 2023");
  });
});
