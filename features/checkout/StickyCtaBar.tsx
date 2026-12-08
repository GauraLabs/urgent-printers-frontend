"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface StickyCtaBarProps {
  total?: ReactNode;
  totalLabel?: string;
  /** Short line above the row: why the CTA is blocked, or sign-in help. */
  note?: ReactNode;
  children: ReactNode;
}

/**
 * Mobile-only fixed bottom bar for the cart/checkout primary CTA. Publishes its height as
 * --sticky-cta-h so MainContent pads the page, and the cookie banner and toasts sit above it.
 */
export function StickyCtaBar({ total, totalLabel = "Total", note, children }: StickyCtaBarProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--sticky-cta-h", `${el.offsetHeight}px`);
    publish();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(publish);
      observer.observe(el);
    }
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--sticky-cta-h");
    };
  }, []);

  return (
    <div
      ref={ref}
      data-testid="sticky-cta-bar"
      className={cn(
        "lg:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)]",
        "border-t border-border bg-background/95 backdrop-blur shadow-[0_-2px_12px_rgba(0,0,0,0.08)]"
      )}
    >
      <div className="px-4 pt-2 pb-2">
        {note && <div className="mb-1.5 text-[11px] leading-snug text-muted-foreground">{note}</div>}
        <div className="flex items-center gap-3">
          {total !== undefined && (
            <div className="min-w-0 shrink-0">
              <p className="text-[11px] leading-none text-muted-foreground">{totalLabel}</p>
              <p className="mt-0.5 font-heading font-bold text-lg leading-tight tabular-nums text-primary">{total}</p>
            </div>
          )}
          <div className="flex-1 min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
