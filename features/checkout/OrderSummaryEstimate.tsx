import Link from "next/link";
import { ROUTES } from "@/lib/constants/routes";
import { capDiscountToMinPayable, estimateOrderTotal } from "@/lib/constants/shipping";
import { cn, formatPrice } from "@/lib/utils";
import { PersonalisationDetails } from "@/features/cart/PersonalisationDetails";
import { personalisationEntries } from "@/lib/templateFields";
import type { AppliedCoupon, CartItem } from "@/types";

interface OrderSummaryEstimateProps {
  items: CartItem[];
  coupon: AppliedCoupon | null;
  className?: string;
}

/** Read-only running total for the address and payment steps (desktop right column); the review step shows the authoritative bill. */
export function OrderSummaryEstimate({ items, coupon, className }: OrderSummaryEstimateProps) {
  const subtotal = items.reduce((sum, i) => sum + i.totalPrice, 0);
  const discount = capDiscountToMinPayable(subtotal, coupon?.discountAmount ?? 0);
  const { shipping, total } = estimateOrderTotal(subtotal, discount);
  const row = "flex justify-between gap-3";
  const personalised = items.filter((i) => personalisationEntries(i.config.templateData).length > 0);
  return (
    <section aria-label="Order summary" className={cn("rounded-2xl border border-border bg-card overflow-hidden shadow-sm", className)}>
      <div className="px-4 py-3 bg-muted/30 border-b border-border flex items-center justify-between gap-3">
        <h2 className="font-heading font-bold text-sm">Order Summary</h2>
        <Link href={ROUTES.cart} className="text-xs text-primary hover:underline">Edit cart</Link>
      </div>
      {personalised.length > 0 && (
        <ul className="px-4 pt-4 space-y-2">
          {personalised.map((item) => (
            <li key={item.cartItemId}>
              <p className="text-xs font-semibold [overflow-wrap:anywhere]">{item.product.name}</p>
              <PersonalisationDetails data={item.config.templateData} productSlug={item.product.slug} />
            </li>
          ))}
        </ul>
      )}
      <dl className="p-4 space-y-2.5 text-sm">
        <div className={row}>
          <dt className="text-muted-foreground">Items ({items.length})</dt>
          <dd className="font-medium">{formatPrice(subtotal)}</dd>
        </div>
        {coupon && (
          <div className={cn(row, "text-success")}>
            <dt className="font-medium">Coupon discount</dt>
            <dd className="font-semibold">−{formatPrice(discount)}</dd>
          </div>
        )}
        <div className={row}>
          <dt className={cn(shipping === 0 ? "text-success" : "text-muted-foreground")}>Shipping</dt>
          <dd className={cn("font-medium", shipping === 0 && "text-success")}>{shipping === 0 ? "Free" : formatPrice(shipping)}</dd>
        </div>
        <div className={cn(row, "border-t border-border pt-3 items-baseline")}>
          <dt className="font-heading font-bold">Total</dt>
          <dd className="font-heading font-bold text-lg text-primary">{formatPrice(total)}</dd>
        </div>
        <p className="text-[11px] text-muted-foreground">Estimate, incl. GST. You&apos;ll confirm the final price on the review step.</p>
      </dl>
    </section>
  );
}
