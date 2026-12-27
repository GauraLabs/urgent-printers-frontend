"use client";

import { useStorefront } from "@/features/site-status/StorefrontUpdates";
import { SiteStatusBannerContent } from "./SiteStatusBannerContent";

// The admin pause and client connectivity failures have separate banners.
const DEFAULT_HALTED_MESSAGE = "We're not accepting new orders right now. Please check back shortly.";

export function SiteStatusBanner() {
  const status = useStorefront()?.status;
  if (!status?.orders_halted) return null;

  return <SiteStatusBannerContent variant="halted" message={status.message ?? DEFAULT_HALTED_MESSAGE} />;
}
