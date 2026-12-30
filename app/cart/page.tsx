"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Trash2, ShoppingBag, ArrowRight } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { EmptyState } from "@/components/common/EmptyState";
import { SafeImage } from "@/components/common/SafeImage";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";
import { useMounted } from "@/hooks/useMounted";
import { amountToFreeShipping, capDiscountToMinPayable, estimateOrderTotal } from "@/lib/constants/shipping";
import { useMediaQuery, BELOW_LG_QUERY } from "@/hooks/useMediaQuery";
import { StickyCtaBar } from "@/features/checkout/StickyCtaBar";
import { CouponRow } from "@/features/cart/CouponRow";
import { ROUTES } from "@/lib/constants/routes";
import { PriceDisplay } from "@/components/common/PriceDisplay";
import { SavingsSummary } from "@/components/common/SavingsSummary";
import { cartLinePrice, cartMrpSavings, cartTotalSavings } from "@/features/cart/savings";
import { formatPrice, slugify, cn, embeddedGst } from "@/lib/utils";
import type { CartItem } from "@/types";
import { LineRateStatus } from "@/features/cart/LineRateStatus";
import { LineStockNotice } from "@/features/cart/LineStockNotice";
import { PersonalisationDetails } from "@/features/cart/PersonalisationDetails";
import { personalisationEntries } from "@/lib/templateFields";
import { refreshCartStock } from "@/features/cart/stockRefresh";
import { hasStockIssues, STOCK_BLOCK_REASON, useCartStockStates } from "@/features/cart/stock";
import { QuantityInput } from "@/components/common/QuantityInput";
import { effectiveBounds } from "@/lib/quantity";

function CartLineQuantity({ item, onChange }: { item: CartItem; onChange: (quantity: number) => void }) {
  const bounds = effectiveBounds({ minOrderQuantity: item.config.minQuantity, maxOrderQuantity: item.config.maxQuantity });
  return (
    <QuantityInput
      compact
      value={item.config.quantity}
      min={bounds.min}
      max={bounds.max}
      unitLabel={item.config.unitLabel}
      onChange={onChange}
    />
  );
}

const SIGN_IN_HELP = "New here? Sign in with your mobile number or Google to create your account and place your order";

function CartSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-pulse">
      <div className="h-8 w-36 bg-muted rounded-xl mb-8" />
      <div className="flex flex-col lg:flex-row gap-8">
        <div className="flex-1 rounded-2xl border border-border overflow-hidden">
          <div className="px-5 py-3 bg-muted/30 border-b border-border h-10" />
          {[1, 2].map((i) => (
            <div key={i} className="flex gap-4 p-5 border-b border-border last:border-0">
              <div className="shrink-0 w-20 h-20 rounded-xl bg-muted" />
              <div className="flex-1 space-y-2.5">
                <div className="h-4 w-2/3 bg-muted rounded-lg" />
                <div className="h-3 w-1/2 bg-muted rounded-lg" />
                <div className="h-3 w-1/3 bg-muted rounded-lg" />
                <div className="flex gap-2 mt-3">
                  <div className="h-7 w-7 bg-muted rounded-lg" />
                  <div className="h-7 w-12 bg-muted rounded-lg" />
                  <div className="h-7 w-7 bg-muted rounded-lg" />
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="lg:w-80 shrink-0">
          <div className="rounded-2xl border border-border p-6 space-y-4">
            <div className="h-5 w-32 bg-muted rounded-lg" />
            <div className="h-px bg-muted" />
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex justify-between">
                <div className="h-4 w-20 bg-muted rounded" />
                <div className="h-4 w-16 bg-muted rounded" />
              </div>
            ))}
            <div className="h-11 w-full bg-muted rounded-xl mt-2" />
          </div>
        </div>
      </div>
    </div>
  );
}


export default function CartPage() {
  const mounted           = useMounted();
  const items             = useCartStore((s) => s.items);
  const removeItem        = useCartStore((s) => s.removeItem);
  const updateQuantity    = useCartStore((s) => s.updateQuantity);
  const subtotal          = useCartStore((s) => s.subtotal());
  const unavailableIds    = useCartStore((s) => s.unavailableIds);
  const rateErrorIds      = useCartStore((s) => s.rateErrorIds);
  const hasPending        = useCartStore((s) => s.items.some((i) => i.pricePending && !unavailableIds.includes(i.cartItemId) && !rateErrorIds.includes(i.cartItemId)));
  const hasUnavailable    = useCartStore((s) => s.items.some((i) => s.unavailableIds.includes(i.cartItemId)));
  const stockStates       = useCartStockStates();
  const hasStockIssue     = hasStockIssues(stockStates);
  const appliedCoupon     = useCartStore((s) => s.appliedCoupon);
  const isAuthenticated   = useAuthStore((s) => s.isAuthenticated);
  const token             = useAuthStore((s) => s.token ?? undefined);

  // Opening the cart re-reads stock, so a restock since the flags were stored clears them.
  useEffect(() => {
    if (mounted) void refreshCartStock(token, { force: true });
  }, [mounted, token]);

  const isMobile          = useMediaQuery(BELOW_LG_QUERY);

  const discount          = capDiscountToMinPayable(subtotal, appliedCoupon?.discountAmount ?? 0);
  const discountedSub     = parseFloat((subtotal - discount).toFixed(2));
  const { shipping, total } = estimateOrderTotal(subtotal, discount);
  const gst               = embeddedGst(total);
  // Display-only: checkout replaces this with the server's totalSavings.
  const mrpSavings        = cartMrpSavings(items);
  const blocked           = hasPending || hasUnavailable || hasStockIssue;
  const blockReason       = hasUnavailable
    ? "An item in your cart is no longer available. Remove it to continue."
    : hasStockIssue ? STOCK_BLOCK_REASON
    : hasPending ? "Updating prices…" : null;
  const signInHref        = `${ROUTES.login}?redirect=${encodeURIComponent(ROUTES.checkout)}`;

  const ctaClasses = "px-3 whitespace-nowrap rounded-xl font-bold text-sm flex items-center justify-center gap-2 bg-brand-orange hover:bg-brand-orange/90 text-brand-orange-foreground transition-all shadow-md shadow-brand-orange/20";
  const checkoutLink = (size: string) => (
    <Link
      href={ROUTES.checkout}
      aria-label="Proceed to Checkout"
      aria-disabled={blocked}
      tabIndex={blocked ? -1 : undefined}
      onClick={(event) => { if (blocked) event.preventDefault(); }}
      className={cn(blocked && "pointer-events-none opacity-60", size, ctaClasses)}
    >
      <span className="min-[400px]:hidden" aria-hidden="true">Checkout</span>
      <span className="max-[399px]:hidden" aria-hidden="true">Proceed to Checkout</span>
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
  const signInLink = (size: string) => (
    <Link href={signInHref} aria-label="Sign In to Checkout" className={cn(size, ctaClasses)}>
      <span className="min-[400px]:hidden" aria-hidden="true">Sign in</span>
      <span className="max-[399px]:hidden" aria-hidden="true">Sign In to Checkout</span>
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );

  if (!mounted) return <CartSkeleton />;

  if (items.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Add products to your cart to get started."
          actionLabel="Browse Products"
          actionHref={ROUTES.products}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="font-heading font-bold text-2xl lg:text-3xl mb-8">Your Cart</h1>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* Items list */}
        <div className="flex-1 min-w-0">
          <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
            <div className="px-5 py-3 bg-muted/30 border-b border-border">
              <p className="text-sm font-semibold">
                {items.length} item{items.length !== 1 ? "s" : ""}
              </p>
            </div>

            <div className="divide-y divide-border">
              {items.map((item) => (
                <div key={item.cartItemId} className="relative grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 p-4 sm:p-5">
                  {/* Image */}
                  <Link
                    href={ROUTES.product(item.product.categorySlug || slugify(item.product.categoryName) || "products", item.product.slug)}
                    className="relative shrink-0 w-20 h-20 self-start rounded-xl overflow-hidden bg-muted border border-border"
                  >
                    {item.product.thumbnailUrl ?? item.product.images[0] ? (
                      <SafeImage
                        src={item.product.thumbnailUrl ?? item.product.images[0]}
                        alt={item.product.name}
                        fill
                        className="object-cover"
                        sizes="80px"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground text-[10px] font-medium px-1 text-center leading-tight">
                        {item.product.name.slice(0, 14)}
                      </div>
                    )}
                  </Link>

                  {/* Details */}
                  <div className="min-w-0">
                    <Link
                      href={ROUTES.product(item.product.categorySlug || slugify(item.product.categoryName) || "products", item.product.slug)}
                      className="font-semibold text-sm hover:text-primary transition-colors line-clamp-1 pr-9"
                    >
                      {item.product.name}
                    </Link>
                    <div className="text-xs text-muted-foreground mt-1 space-y-0.5 pr-9">
                      {item.config.sizeLabel && <p>{item.config.sizeLabel}</p>}
                      {(item.config.paperLabel || item.config.finishLabel || item.config.sides) && (
                        <p>
                          {[
                            item.config.paperLabel,
                            item.config.finishLabel,
                            item.config.sides
                              ? (item.config.sides.toLowerCase().includes("double") ? "Double-sided" : "Single-sided")
                              : undefined,
                          ].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      <p className="text-primary font-medium">{item.config.turnaroundLabel}</p>
                    </div>
                    <PersonalisationDetails data={item.config.templateData} productSlug={item.product.slug} className="mt-1.5" />
                  </div>

                  {/* Qty + price: full card width under the image below sm, in the details column from sm */}
                  <div className="mt-3 space-y-2 min-w-0 max-sm:col-span-2 sm:col-start-2">
                      <LineRateStatus cartItemId={item.cartItemId} />
                      <LineStockNotice state={stockStates[item.cartItemId]} unitLabel={item.config.unitLabel} />
                      <CartLineQuantity item={item} onChange={(q) => updateQuantity(item.cartItemId, q)} />
                      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                        <PriceDisplay
                          variant="line"
                          prefix="×"
                          {...cartLinePrice(item)}
                        />
                        <p className="shrink-0 ml-auto font-heading font-bold text-base">
                          {item.pricePending && !unavailableIds.includes(item.cartItemId) && !rateErrorIds.includes(item.cartItemId) ? <span className="text-sm font-medium text-muted-foreground">Updating price…</span> : formatPrice(item.totalPrice)}
                        </p>
                      </div>
                  </div>

                  {/* Remove */}
                  <button
                    onClick={() => removeItem(item.cartItemId)}
                    aria-label={`Remove ${item.product.name}`}
                    className="absolute top-2 right-2 size-11 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {items.some((i) => personalisationEntries(i.config.templateData).length > 0) && (
            <p className="mt-3 text-xs text-muted-foreground">
              Please check the spellings above. To change one, remove the item and add it again from the product page.
            </p>
          )}

          <div className="mt-4 flex items-center justify-between">
            <Link
              href={ROUTES.products}
              className="text-sm text-primary hover:underline flex items-center gap-1"
            >
              ← Continue Shopping
            </Link>
          </div>
        </div>

        {/* Order summary */}
        <div className="lg:w-80 shrink-0">
          <div className="rounded-2xl border border-border bg-card sticky top-20 overflow-hidden shadow-sm">
            {/* Header */}
            <div className="px-5 py-3.5 bg-muted/30 border-b border-border">
              <h2 className="font-heading font-bold text-sm">Order Summary</h2>
            </div>

            <div className="p-5 space-y-4">
              <CouponRow
                items={items}
                subtotal={subtotal}
                token={token}
                discount={discount}
                eligibleItemIds={appliedCoupon?.eligibleItemIds}
                eligibleLineIndexes={appliedCoupon?.eligibleLineIndexes}
                scope={appliedCoupon?.scope}
              />

              {/* Line items */}
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Items subtotal</span>
                  <span className="font-medium">{hasPending ? "Updating…" : formatPrice(subtotal)}</span>
                </div>

                {appliedCoupon && (
                  <>
                    <div className="flex justify-between text-success">
                      <span className="font-medium">Coupon discount</span>
                      <span className="font-bold">−{formatPrice(discount)}</span>
                    </div>
                    <div className="flex justify-between border-t border-dashed border-border pt-2">
                      <span className="text-muted-foreground text-xs">After coupon</span>
                      <span className="font-semibold text-xs">{hasPending ? "…" : formatPrice(discountedSub)}</span>
                    </div>
                  </>
                )}

                <div className="flex justify-between">
                  <div>
                    <span className={cn(shipping === 0 ? "text-success" : "text-muted-foreground")}>Shipping</span>
                    <p className="text-[10px] text-muted-foreground">
                      {shipping === 0
                        ? "Free — items total ₹999 or more"
                        : `Add ${formatPrice(amountToFreeShipping(subtotal))} of items for free shipping`}
                    </p>
                  </div>
                  <span className={cn("font-medium", shipping === 0 && "text-success")}>
                    {shipping === 0 ? "Free" : formatPrice(shipping)}
                  </span>
                </div>
              </div>

              <Separator />

              {/* Total */}
              <div className="flex justify-between items-baseline">
                <div>
                  <p className="font-heading font-bold text-base">Total</p>
                  <p className="text-[10px] text-muted-foreground">Incl. GST: {hasPending ? "…" : formatPrice(gst)}</p>
                </div>
                <p className="font-heading font-bold text-xl text-primary">{hasPending ? "Updating…" : formatPrice(total)}</p>
              </div>

              <SavingsSummary
                variant="inline"
                savings={{ total: cartTotalSavings(items, discount), mrp: mrpSavings, coupon: discount }}
              />

              {/* Checkout CTA: in the sticky bar below lg, here on desktop */}
              {blockReason && !isMobile && <p role="status" className="text-xs text-center text-muted-foreground">{blockReason}</p>}
              {!isMobile && (isAuthenticated ? checkoutLink("w-full h-11") : (
                <div className="space-y-2">
                  {signInLink("w-full h-11")}
                  <p className="text-xs text-center text-muted-foreground">{SIGN_IN_HELP}</p>
                </div>
              ))}
              {isMobile && !isAuthenticated && <p className="text-xs text-center text-muted-foreground">{SIGN_IN_HELP}</p>}

              <div className="flex items-center justify-center gap-4">
                {["Visa", "Mastercard", "UPI", "COD"].map((m) => (
                  <span key={m} className="text-[10px] font-medium text-muted-foreground border border-border rounded px-1.5 py-0.5">
                    {m}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {isMobile && (
        <StickyCtaBar
          total={hasPending ? "Updating…" : formatPrice(total)}
          note={blockReason ?? (isAuthenticated ? undefined : "New? Sign in with your mobile number or Google to order.")}
        >
          {isAuthenticated ? checkoutLink("w-full h-12") : signInLink("w-full h-12")}
        </StickyCtaBar>
      )}
    </div>
  );
}
