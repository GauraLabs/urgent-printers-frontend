"use client";

import { usePathname } from "next/navigation";

const PDP_RE = /^\/products\/[^/]+\/[^/]+\/?$/;

/**
 * Pages that own the bottom edge on mobile: the product page (sticky Add to
 * Cart bar), the cart and checkout. The tab bar would stack under or beside
 * their own controls, so it is hidden there.
 */
export function isBottomNavHidden(pathname: string): boolean {
  return PDP_RE.test(pathname) || pathname === "/cart" || pathname.startsWith("/cart/") || pathname.startsWith("/checkout");
}

/** Mobile bottom clearance the page needs: tab bar, the PDP's sticky bar, the cart/checkout CTA bar (sized by --sticky-cta-h), or nothing. */
export type BottomInset = "nav" | "sticky" | "cta" | "none";

const CTA_BAR_RE = /^\/(cart|checkout)\/?$/;

export function getBottomInset(pathname: string): BottomInset {
  if (!isBottomNavHidden(pathname)) return "nav";
  if (PDP_RE.test(pathname)) return "sticky";
  return CTA_BAR_RE.test(pathname) ? "cta" : "none";
}

export function useBottomInset(): BottomInset {
  return getBottomInset(usePathname());
}
