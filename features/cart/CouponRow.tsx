"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronRight, CheckCircle2, Loader2, Tag, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CouponMinNote, CouponScopeNote } from "./CouponScopeNote";
import { useCouponControl } from "./useCouponControl";
import { useCartStore } from "./store";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn, formatPrice } from "@/lib/utils";
import { MIN_PAYABLE } from "@/lib/constants/shipping";
import type { CartItem, CouponScope } from "@/types";

/** From this width the coupon form expands in place; below it, a compact bottom sheet. */
export const INLINE_COUPON_QUERY = "(min-width: 640px)";

interface CouponRowProps {
  items: CartItem[];
  subtotal: number;
  token?: string;
  /** What the coupon takes off right now (the server's figure on review). */
  discount: number;
  /** Disables opening, applying and removing (e.g. while an order is being placed). */
  disabled?: boolean;
  onChanged?: () => void;
  eligibleItemIds?: string[];
  eligibleLineIndexes?: number[];
  scope?: CouponScope;
  className?: string;
}

/** Distance the on-screen keyboard covers at the bottom of the layout viewport (iOS does not resize it). */
function useKeyboardOffset(active: boolean): number {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !vv) return;
    const update = () => setOffset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      setOffset(0);
    };
  }, [active]);
  return active ? offset : 0;
}

export function CouponRow({
  items, subtotal, token, discount, disabled = false, onChanged,
  eligibleItemIds, eligibleLineIndexes, scope, className,
}: CouponRowProps) {
  const appliedCoupon = useCartStore((s) => s.appliedCoupon);
  const { apply, remove, pending, error, clearError } = useCouponControl({ items, subtotal, token, onChanged });
  const inline = useMediaQuery(INLINE_COUPON_QUERY);
  // Open state and the typed code live here, so crossing the breakpoint while open keeps both.
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const inputId = useId();
  const errorId = useId();
  const keyboardOffset = useKeyboardOffset(open && !inline);
  const rowRef = useRef<HTMLButtonElement>(null);
  const appliedRef = useRef<HTMLDivElement>(null);
  const focusRowRef = useRef(false);
  const focusAppliedRef = useRef(false);

  useEffect(() => {
    if (!appliedCoupon && focusRowRef.current) {
      focusRowRef.current = false;
      rowRef.current?.focus();
    }
    if (appliedCoupon && focusAppliedRef.current) {
      focusAppliedRef.current = false;
      appliedRef.current?.focus();
    }
  });

  function close(returnFocus: boolean): void {
    setOpen(false);
    setCode("");
    clearError();
    if (returnFocus) focusRowRef.current = true;
  }

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (disabled || pending || !code.trim()) return;
    if (await apply(code)) {
      focusAppliedRef.current = true;
      close(false);
    }
  }

  if (appliedCoupon) {
    return (
      <div ref={appliedRef} tabIndex={-1} className={cn("rounded-xl bg-success/5 border border-success/30 px-3 py-1.5 outline-none", className)}>
        <div className="flex items-center gap-2 min-h-11 lg:min-h-9">
          <CheckCircle2 size={16} className="text-success shrink-0" aria-hidden="true" />
          <p className="flex-1 min-w-0 text-sm font-semibold text-success [overflow-wrap:anywhere]">
            {appliedCoupon.code} applied{discount > 0 ? ` · you save ${formatPrice(discount)}` : ""}
          </p>
          <button
            type="button"
            onClick={remove}
            disabled={disabled}
            aria-label={`Remove coupon ${appliedCoupon.code}`}
            className="shrink-0 min-h-11 min-w-11 lg:min-h-9 px-2 rounded-lg text-sm font-semibold text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
          >
            Remove
          </button>
        </div>
        {appliedCoupon.description && <p className="text-[11px] text-muted-foreground truncate">{appliedCoupon.description}</p>}
        {appliedCoupon.discountCapped && <p className="text-[11px] text-muted-foreground">Discount limited: minimum payable is ₹{MIN_PAYABLE}.</p>}
        <CouponScopeNote items={items} eligibleItemIds={eligibleItemIds} eligibleLineIndexes={eligibleLineIndexes} scope={scope} />
        <CouponMinNote coupon={{ ...appliedCoupon, scope }} />
      </div>
    );
  }

  const field = (
    <>
      <label htmlFor={inputId} className="sr-only">Coupon code</label>
      <input
        id={inputId}
        type="text"
        value={code}
        onChange={(e) => { setCode(e.target.value.toUpperCase()); clearError(); }}
        placeholder="Coupon code"
        autoFocus
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          "min-w-0 flex-1 h-11 lg:h-10 px-3 rounded-xl border bg-background text-base lg:text-sm font-mono tracking-widest uppercase",
          "focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors",
          error ? "border-destructive" : "border-border"
        )}
      />
      <button
        type="submit"
        disabled={disabled || pending || !code.trim()}
        className="shrink-0 h-11 lg:h-10 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
      >
        {pending ? <><Loader2 size={15} className="animate-spin" aria-hidden="true" /><span className="sr-only">Checking</span></> : "Apply"}
      </button>
    </>
  );
  const errorLine = <p id={errorId} role="alert" className={cn("text-xs text-destructive", error && "pt-1.5")}>{error}</p>;

  if (open && inline) {
    return (
      <form
        onSubmit={handleSubmit}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(true); } }}
        aria-label="Apply coupon"
        className={className}
      >
        <div className="flex items-center gap-2">
          {field}
          <button
            type="button"
            onClick={() => close(true)}
            aria-label="Cancel"
            className="shrink-0 size-11 lg:size-10 flex items-center justify-center rounded-xl text-muted-foreground hover:bg-muted transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {errorLine}
      </form>
    );
  }

  return (
    <>
      <button
        ref={rowRef}
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={cn(
          "w-full min-h-11 lg:min-h-10 flex items-center gap-2.5 px-3 rounded-xl border border-dashed border-border",
          "text-sm font-medium hover:border-primary/50 hover:bg-muted/30 transition-colors disabled:opacity-50",
          className
        )}
      >
        <Tag size={15} className="text-primary shrink-0" aria-hidden="true" />
        <span className="flex-1 text-left">Apply coupon</span>
        <ChevronRight size={16} className="text-muted-foreground shrink-0" aria-hidden="true" />
      </button>

      {!inline && (
        <Sheet open={open} onOpenChange={(next) => { if (!next) close(true); }}>
          <SheetContent side="bottom" className="rounded-t-2xl gap-0" style={keyboardOffset ? { bottom: keyboardOffset } : undefined}>
            <form onSubmit={handleSubmit} className="w-full max-w-md mx-auto pb-[env(safe-area-inset-bottom)]">
              <SheetHeader className="pb-2">
                <SheetTitle>Apply coupon</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-4">
                <div className="flex items-center gap-2">{field}</div>
                {errorLine}
              </div>
            </form>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
