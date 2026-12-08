"use client";

import { useBottomInset } from "@/features/navigation/bottomNav";

// Below the footer on cart/checkout: room for the fixed CTA bar (--sticky-cta-h) and the cookie banner
// stacked above it (--cookie-banner-h), so the last footer link can scroll clear of both.
export function BottomInsetSpacer() {
  const inset = useBottomInset();
  if (inset !== "cta") return null;
  return <div aria-hidden="true" data-testid="bottom-inset-spacer" className="lg:hidden" style={{ height: "calc(var(--sticky-cta-h, 0px) + var(--cookie-banner-h, 0px))" }} />;
}
