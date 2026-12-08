"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConsent } from "@/hooks/useConsent";
import { useBottomInset } from "@/features/navigation/bottomNav";
import { cn } from "@/lib/utils";

// Non-blocking bar, not a modal: no backdrop, no scroll-lock, page stays
// fully interactive underneath. React-mounted while status === "undecided"
// (useConsent reports "undecided" during SSR/first paint even for decided
// visitors, since localStorage isn't readable server-side) — that gap is
// covered by the [data-cookie-consent-banner] attribute here plus the
// CONSENT_INIT_SCRIPT inline script in app/layout.tsx + the CSS rule in
// globals.css, which hide this element for the first frame pre-hydration
// when a decided status is already in localStorage. Once accept/reject
// fires, this unmounts and never reappears (persisted) — see lib/consent.ts.
// Positioned above MobileBottomNav (fixed, h-16, z-40) on mobile so the two
// never overlap; MobileBottomNav is lg:hidden so bottom-0 is safe at lg+.
export function CookieConsentBanner() {
  const { status, accept, reject } = useConsent();
  const inset = useBottomInset();
  const ref = useRef<HTMLDivElement>(null);
  const showing = status === "undecided";

  // On cart/checkout the page reserves room below the footer for this banner (BottomInsetSpacer).
  useEffect(() => {
    const el = ref.current;
    if (!showing || inset !== "cta" || !el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--cookie-banner-h", `${el.offsetHeight}px`);
    publish();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(publish);
      observer.observe(el);
    }
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--cookie-banner-h");
    };
  }, [showing, inset]);

  if (status !== "undecided") return null;

  return (
    <div
      ref={ref}
      data-cookie-consent-banner
      role="region"
      aria-label="Cookie consent"
      className={cn("fixed inset-x-0 lg:bottom-0 z-50 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 shadow-[0_-2px_12px_rgba(0,0,0,0.08)]", inset === "nav" ? "bottom-[65px]" : inset === "cta" ? "bottom-[var(--sticky-cta-h,0px)]" : "bottom-0")}
    >
      <div className="max-w-7xl mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-2.5 flex-1 min-w-0">
          <Cookie size={18} className="shrink-0 mt-0.5 text-muted-foreground" />
          <p className="text-xs sm:text-sm text-muted-foreground">
            We use cookies to run essential site features and, with your consent, to understand how the
            site is used.{" "}
            <Link href="/policies/cookies" className="underline underline-offset-2 font-medium text-foreground">
              Read our cookie policy
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={reject}>
            Reject non-essential
          </Button>
          <Button variant="default" size="sm" onClick={accept}>
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}
