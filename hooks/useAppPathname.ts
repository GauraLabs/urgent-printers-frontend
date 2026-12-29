"use client";

import { usePathname } from "next/navigation";
import { CATEGORY_LISTING_PREFIX } from "@/lib/categoryListingRoutes";

// Vercel's ISR revalidation renders the home page with pathname "/index"
// (its RSC payload carries canonical parts ["", "index"]) while the browser
// hydrates with "/". Any element gated on pathname === "/" then mismatches,
// React throws #418, and the whole document is client-rendered from scratch.
// Filtered category URLs are rewritten to an internal route (next.config.ts), whose path
// a server render may see while the browser shows the public one.
export function normalizePathname(pathname: string): string {
  if (pathname === "/index") return "/";
  return pathname.startsWith(`${CATEGORY_LISTING_PREFIX}/`)
    ? `/products${pathname.slice(CATEGORY_LISTING_PREFIX.length)}`
    : pathname;
}

export function useAppPathname(): string {
  return normalizePathname(usePathname());
}
