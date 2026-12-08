"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Focus and scroll a freshly shown panel into view, clear of the mobile sticky bar. */
function useRevealOnMount() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, []);
  return ref;
}

const PANEL = "rounded-2xl border p-4 text-sm outline-none scroll-mb-[calc(var(--sticky-cta-h,0px)+1rem)]";

interface FailureProps {
  onTryAgain: () => void;
  /** Present only when Cash on Delivery is enabled and eligible; selects it for review, never places it. */
  onPayWithCod?: () => void;
  /** Where "Edit order" goes; omitted where there is no cart to edit. */
  editHref?: string;
  onCheckPayment: () => void;
  disabled?: boolean;
  className?: string;
}

export function PaymentFailurePanel({ onTryAgain, onPayWithCod, editHref, onCheckPayment, disabled, className }: FailureProps) {
  const ref = useRevealOnMount();
  return (
    <div ref={ref} tabIndex={-1} role="alert" data-testid="payment-failure-panel" className={cn(PANEL, "border-destructive/30 bg-destructive/5", className)}>
      <div className="flex items-start gap-2.5">
        <AlertCircle size={18} className="text-destructive shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold text-destructive">Payment not completed</p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Your order is saved, nothing was confirmed. If money was debited, don&apos;t pay again — we&apos;ll check it.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={onTryAgain}
          disabled={disabled}
          className="h-11 rounded-xl bg-brand-orange text-brand-orange-foreground font-bold text-sm hover:bg-brand-orange/90 disabled:opacity-60 transition-colors"
        >
          Try again
        </button>
        {onPayWithCod && (
          <button
            type="button"
            onClick={onPayWithCod}
            disabled={disabled}
            className="h-11 rounded-xl border border-border text-sm font-semibold hover:bg-muted disabled:opacity-60 transition-colors"
          >
            Pay with Cash on Delivery
          </button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {editHref ? <Link href={editHref} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "px-2")}>Edit order</Link> : <span />}
          <button type="button" onClick={onCheckPayment} disabled={disabled} className="text-xs text-primary hover:underline px-2 min-h-8 disabled:opacity-60">
            Finished paying? Check payment
          </button>
        </div>
      </div>
    </div>
  );
}

interface CheckingProps {
  stage: "checking" | "still_checking";
  orderNumber?: string;
  onCheckAgain: () => void;
  /** Offered while still checking only when no payment of ours is known to have gone through. */
  onTryAgain?: () => void;
  className?: string;
}

export function PaymentCheckingPanel({ stage, orderNumber, onCheckAgain, onTryAgain, className }: CheckingProps) {
  const ref = useRevealOnMount();
  const still = stage === "still_checking";
  return (
    <div ref={ref} tabIndex={-1} role="status" data-testid="payment-checking-panel" className={cn(PANEL, "border-primary/30 bg-primary/5", className)}>
      <div className="flex items-start gap-2.5">
        {!still && <Loader2 size={18} className="animate-spin text-primary shrink-0 mt-0.5" aria-hidden="true" />}
        <div className="min-w-0">
          <p className="font-semibold">{still ? "Still checking" : "Checking your payment…"}</p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            {still
              ? `We haven't heard back from the bank yet${orderNumber ? ` for order #${orderNumber}` : ""}. Please don't pay again — if the money was taken we'll confirm your order or refund it.`
              : "This can take a minute. Please don't pay again."}
          </p>
        </div>
      </div>
      {still && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onCheckAgain} className="h-10 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors">
            Check again
          </button>
          {onTryAgain && (
            <button type="button" onClick={onTryAgain} className="h-10 px-4 rounded-xl border border-border text-sm font-semibold hover:bg-muted transition-colors">
              Try again
            </button>
          )}
          <Link href="/contact" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "px-2")}>Contact us</Link>
        </div>
      )}
    </div>
  );
}

/** A calm inline answer (earlier payment could not be checked, checkout already running): Pay stays usable. */
export function PaymentNoticePanel({ message, className }: { message: string; className?: string }) {
  const ref = useRevealOnMount();
  return (
    <div ref={ref} tabIndex={-1} role="alert" data-testid="payment-notice-panel" className={cn(PANEL, "border-border bg-muted/40", className)}>
      <div className="flex items-start gap-2.5">
        <AlertCircle size={18} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm leading-relaxed">{message}</p>
      </div>
    </div>
  );
}
