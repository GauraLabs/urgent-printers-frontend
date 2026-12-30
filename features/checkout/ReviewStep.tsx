"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Loader2, MapPin, CreditCard,
  Banknote, AlertCircle, Lock, RefreshCw,
} from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { SafeImage } from "@/components/common/SafeImage";
import { useCartStore } from "@/features/cart/store";
import { PriceDisplay } from "@/components/common/PriceDisplay";
import { SavingsSummary, savingsFromPricing, type Savings } from "@/components/common/SavingsSummary";
import { cartLinePrice, cartMrpSavings, cartTotalSavings, isLineEligible } from "@/features/cart/savings";
import { CouponRow } from "@/features/cart/CouponRow";
import { StickyCtaBar } from "./StickyCtaBar";
import { useAuthStore } from "@/features/auth/store";
import { useMediaQuery, BELOW_LG_QUERY } from "@/hooks/useMediaQuery";
import { ROUTES } from "@/lib/constants/routes";
import { formatQty } from "@/lib/quantity";
import { formatPrice, cn, embeddedGst } from "@/lib/utils";
import type { CartItem, Address, OrderPreview } from "@/types";
import type { PaymentMethod } from "./PaymentStep";
import { PersonalisationDetails } from "@/features/cart/PersonalisationDetails";
import { personalisationEntries } from "@/lib/templateFields";
import { STEP_HEADING_ID } from "./stepHeading";
import { SHIPPING_THRESHOLD, amountToFreeShipping } from "@/lib/constants/shipping";
import { computeReviewPricing } from "./reviewPricing";

interface ReviewStepProps {
  items: CartItem[];
  address: Omit<Address, "id" | "userId" | "isDefault">;
  paymentMethod: PaymentMethod;
  preview: OrderPreview | null;
  previewLoading: boolean;
  previewError: string | null;
  onPlaceOrder: () => Promise<void>;
  onBack: () => void;
  offerWhatsapp?: boolean;
  whatsappRequested?: boolean;
  onWhatsappChange?: (value: boolean) => void;
  isPlacing: boolean;
  ordersHalted: boolean;
  haltMessage: string | null;
  /** Set when the server's prices differ from what the customer saw in the cart. */
  priceNotice: string | null;
  /** Server rejected the personalisation details: blocks paying until the customer fixes them on the product page. */
  personalisationNotice?: { message: string; href: string | null } | null;
  onRetryPreview?: () => void;
  /** The server definitively refused this order's total (422 invalid_order_total): nothing to retry, Pay stays off until the coupon/cart changes. */
  previewRejected?: boolean;
  /** 429 coupon_rate_limited: the message is shown, Pay waits; Retry or removing the coupon continues. */
  previewRateLimited?: boolean;
  /** Called once the store holds the new coupon (or none); the parent re-runs the authoritative preview. */
  onCouponChanged?: () => void;
  /** From lg up the price breakdown, errors and Pay render (portaled, one instance) into this element, the checkout's right column. */
  summaryTarget?: HTMLElement | null;
  /** The payment failure / checking panel, shown right above Pay. */
  paymentPanel?: ReactNode;
  /** A payment is being verified or checked: Pay stays locked and says so. */
  paymentChecking?: boolean;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  online: "Pay Online (Razorpay)",
  cod:    "Cash on Delivery",
};

export function ReviewStep({
  items, address, paymentMethod,
  preview, previewLoading, previewError,
  onPlaceOrder, onBack, isPlacing,
  offerWhatsapp, whatsappRequested, onWhatsappChange,
  ordersHalted, haltMessage, priceNotice, personalisationNotice, onRetryPreview,
  previewRejected = false, previewRateLimited = false, onCouponChanged, summaryTarget, paymentPanel, paymentChecking = false,
}: ReviewStepProps) {
  const isMobile = useMediaQuery(BELOW_LG_QUERY);
  const token = useAuthStore((s) => s.token ?? undefined);
  const appliedCoupon = useCartStore((s) => s.appliedCoupon);

  // Use server-confirmed pricing when available; fall back to client estimate
  const { subtotal, discount, shipping, total } = computeReviewPricing(items, appliedCoupon, preview);
  // The preview is authoritative; the applied coupon's scope covers the time before it arrives.
  const eligibleIds   = appliedCoupon ? (preview?.eligibleItemIds ?? appliedCoupon.eligibleItemIds) : undefined;
  const eligibleLines = appliedCoupon ? (preview?.eligibleLineIndexes ?? appliedCoupon.eligibleLineIndexes) : undefined;
  const discountedSub = preview ? (preview.pricing.subtotal - preview.pricing.discountAmount) : parseFloat((subtotal - discount).toFixed(2));
  // Shipping is judged on the items subtotal before the coupon. The preview is authoritative, even
  // when an older backend still charges shipping above the threshold.
  const gst           = preview?.pricing.gstAmount ?? embeddedGst(total);
  const toFreeShipping = amountToFreeShipping(preview?.pricing.subtotal ?? subtotal);
  // Server-confirmed totalSavings when the preview is in; otherwise a client
  // estimate (MRP savings + coupon). Either way each part is counted once.
  // The coupon row already names the code, so the summary leaves it out.
  const savings: Savings = preview
    ? { ...savingsFromPricing(preview.pricing), couponCode: undefined }
    : {
        total: cartTotalSavings(items, discount),
        mrp: cartMrpSavings(items),
        coupon: discount,
      };

  const payDisabled = isPlacing || previewLoading || ordersHalted || Boolean(personalisationNotice) || previewRejected || previewRateLimited;
  const barNote = personalisationNotice
    ? "Fix your item details to continue."
    : previewRateLimited ? "Wait a moment and retry, or remove the coupon to continue." : previewRejected ? "Remove the coupon or change your cart to continue." : ordersHalted ? "Orders are temporarily paused." : undefined;
  // In the mobile bar the amount sits next to the button, so the button says just the action; the
  // accessible name still carries the amount.
  const payButton = (size: string, compact = false) => (
    <button
      onClick={onPlaceOrder}
      aria-label={compact && !isPlacing && !paymentChecking && !previewLoading && !ordersHalted
        ? (paymentMethod === "cod" ? `Place Order · ${formatPrice(total)}` : `Pay ${formatPrice(total)} securely`)
        : undefined}
      disabled={payDisabled}
      className={cn(
        size,
        "rounded-xl font-bold text-sm flex items-center justify-center gap-2",
        "bg-brand-orange hover:bg-brand-orange/90 text-brand-orange-foreground",
        "disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-md shadow-brand-orange/20"
      )}
    >
      {paymentChecking ? (
        <>
          <Loader2 size={16} className="animate-spin" />
          Checking payment…
        </>
      ) : isPlacing ? (
        <>
          <Loader2 size={16} className="animate-spin" />
          {paymentMethod === "cod" ? "Placing Order…" : "Opening Razorpay…"}
        </>
      ) : previewLoading ? (
        <>
          <Loader2 size={16} className="animate-spin" />
          Verifying order…
        </>
      ) : ordersHalted ? (
        "Orders paused"
      ) : paymentMethod === "cod" ? (
        <>{compact ? "Place order" : `Place Order · ${formatPrice(total)}`}</>
      ) : (
        <><Lock size={14} /> {compact ? "Pay securely" : `Pay ${formatPrice(total)} securely`}</>
      )}
    </button>
  );

  const portal = !isMobile && summaryTarget ? summaryTarget : null;
  const backButton = (
    <button
      onClick={onBack}
      disabled={isPlacing}
      className="h-12 px-5 rounded-xl text-sm font-medium border border-border hover:bg-muted transition-colors disabled:opacity-50"
    >
      ← Back
    </button>
  );

  const tight = Boolean(portal);
  const summaryBody = (
    <div className={cn("space-y-5", tight && "space-y-3")}>
      {/* ── Price breakdown ── */}
      <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="px-4 py-3 bg-muted/30 border-b border-border flex items-center justify-between">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Price Breakdown</p>
          {previewLoading ? (
            <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Loader2 size={10} className="animate-spin" /> Confirming prices…
            </span>
          ) : (
            <p className="text-[10px] text-muted-foreground">All amounts in INR</p>
          )}
        </div>

        <div className={cn("p-4 space-y-4", tight && "p-3 space-y-3")}>

          <CouponRow
            items={items}
            subtotal={subtotal}
            token={token}
            discount={discount}
            disabled={isPlacing}
            onChanged={onCouponChanged}
            eligibleItemIds={eligibleIds}
            eligibleLineIndexes={eligibleLines}
            scope={preview?.couponScope ?? appliedCoupon?.scope}
          />

          <Separator />

          {/* Line items */}
          <div className="space-y-3 text-sm">

            {/* Items subtotal */}
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                Items subtotal
                <span className="text-xs ml-1">({items.length} product{items.length !== 1 ? "s" : ""})</span>
              </span>
              <span className="font-medium">{formatPrice(subtotal)}</span>
            </div>

            {/* Coupon discount */}
            {appliedCoupon && (
              <div className="flex justify-between text-success">
                <span className="font-medium">Coupon discount</span>
                <span className="font-bold text-base">−{formatPrice(discount)}</span>
              </div>
            )}

            {/* After-discount subtotal — only show when coupon applied */}
            {appliedCoupon && !tight && (
              <div className="flex justify-between border-t border-dashed border-border pt-2">
                <span className="text-muted-foreground text-xs">After coupon</span>
                <span className="font-semibold">{formatPrice(discountedSub)}</span>
              </div>
            )}

            {/* Shipping */}
            <div className="flex justify-between">
              <div>
                <span className={cn("font-medium", shipping === 0 ? "text-success" : "text-muted-foreground")}>
                  Shipping
                </span>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {shipping === 0
                    ? `Free — items total ₹${SHIPPING_THRESHOLD} or more`
                    : toFreeShipping > 0
                      ? `Free from ₹${SHIPPING_THRESHOLD} of items · Add ${formatPrice(toFreeShipping)} more`
                      : "Standard shipping"}
                </p>
              </div>
              <span className={cn("font-medium", shipping === 0 && "text-success")}>
                {shipping === 0 ? "Free" : formatPrice(shipping)}
              </span>
            </div>
          </div>

          <Separator />

          {/* Total payable */}
          <div className="flex justify-between items-baseline">
            <div>
              <p className="font-heading font-bold text-lg">Total Payable</p>
              <p className="text-[11px] text-muted-foreground">Inclusive of GST: {formatPrice(gst)}</p>
            </div>
            <p className="font-heading font-bold text-2xl text-primary">{formatPrice(total)}</p>
          </div>

          <SavingsSummary savings={savings} variant={tight ? "inline" : "banner"} compact={tight} />

          {offerWhatsapp && (
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="accent-primary w-4 h-4 mt-0.5 rounded shrink-0"
                checked={Boolean(whatsappRequested)}
                onChange={(event) => onWhatsappChange?.(event.target.checked)}
              />
              <span>
                <span className="font-medium">Send me order updates from Urgent Printers on WhatsApp</span>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  You can turn this off anytime in your profile, or reply STOP.
                </span>
              </span>
            </label>
          )}

          {/* Payment instruction — COD */}
          {paymentMethod === "cod" && (
            <div className="flex items-start gap-3 p-4 rounded-xl bg-primary/5 border border-primary/20">
              <Banknote size={18} className="text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-primary">
                  Pay {formatPrice(total)} in cash on delivery
                </p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Keep the exact amount ready when our delivery partner arrives.
                  No online payment needed right now.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  );

  const summaryFooter = (
    <div className={cn("space-y-3", !tight && "space-y-5")}>
      {paymentPanel}
      {personalisationNotice && (
        <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-destructive/5 border border-destructive/20 text-xs">
          <AlertCircle size={14} className="text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-destructive">Personalisation needs fixing</p>
            <p className="text-muted-foreground mt-0.5">{personalisationNotice.message}</p>
            <p className="text-muted-foreground mt-1">Remove this item from your cart and add it again with the corrected details.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href={ROUTES.cart} className="inline-flex items-center h-8 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors">
                Go to cart
              </Link>
              {personalisationNotice.href && (
                <Link href={personalisationNotice.href} className="inline-flex items-center h-8 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors">
                  View product
                </Link>
              )}
              {onRetryPreview && (
                <button
                  type="button"
                  onClick={onRetryPreview}
                  disabled={previewLoading}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors disabled:opacity-50"
                >
                  <RefreshCw size={12} className={previewLoading ? "animate-spin" : undefined} aria-hidden="true" /> Re-check
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview error — shown if server couldn't compute pricing */}
      {previewError && (
        <div role={previewRejected || previewRateLimited ? "alert" : undefined} className="flex items-start gap-2 p-3 rounded-xl bg-destructive/5 border border-destructive/20 text-xs">
          <AlertCircle size={14} className="text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-destructive">{previewRateLimited ? "Coupon check paused" : previewRejected ? "This order can't be placed as it is" : "Could not confirm pricing"}</p>
            <p className="text-muted-foreground mt-0.5">
              {previewRateLimited
                ? `${previewError} Wait a moment and tap Retry, or remove the coupon above to continue.`
                : previewRejected
                  ? `${previewError} Remove the coupon above or change your cart to continue.`
                  : `${previewError} Shown amounts are estimates. You can still place the order.`}
            </p>
            {onRetryPreview && !previewRejected && (
              <button
                type="button"
                onClick={onRetryPreview}
                disabled={previewLoading}
                className="mt-2 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors disabled:opacity-50"
              >
                <RefreshCw size={12} className={previewLoading ? "animate-spin" : undefined} aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* Order-halt notice — separate from the pricing-preview error above;
          this blocks placing the order rather than just estimating it */}
      {ordersHalted && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/5 border border-destructive/20 text-xs">
          <AlertCircle size={14} className="text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-destructive">Orders temporarily paused</p>
            <p className="text-muted-foreground mt-0.5">
              {haltMessage ?? "We're not accepting new orders right now. Please check back shortly."}
            </p>
          </div>
        </div>
      )}

      {paymentMethod !== "cod" && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Lock size={13} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <span>You&apos;ll pay on Razorpay&apos;s secure screen. If payment doesn't go through, your order is saved and you can try again here.</span>
        </p>
      )}

      {portal ? payButton("w-full h-12") : (
        <div className="flex gap-3">
          {backButton}
          {!isMobile && payButton("flex-1 h-12")}
        </div>
      )}
    </div>
  );

  const summaryBlock = tight ? (
    <div className="flex flex-col min-h-0 gap-3">
      <div className="min-h-0 overflow-y-auto p-1 -m-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{summaryBody}</div>
      <div className="shrink-0">{summaryFooter}</div>
    </div>
  ) : (
    <div className="space-y-5">{summaryBody}{summaryFooter}</div>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h2 id={STEP_HEADING_ID} tabIndex={-1} className="font-heading font-bold text-lg outline-none">Review Your Order</h2>
        <p className="text-muted-foreground text-sm mt-1">Everything looks right? Place your order below.</p>
      </div>

      {priceNotice && (
        <div role="status" className="flex items-start gap-2 p-3 rounded-xl bg-brand-orange/10 border border-brand-orange/40 text-xs text-foreground">
          <RefreshCw size={14} className="text-foreground shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Prices have been updated</p>
            <p className="text-muted-foreground mt-0.5">{priceNotice}</p>
          </div>
        </div>
      )}

      {/* Items */}
      <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="px-4 py-2.5 bg-muted/30 border-b border-border">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {items.length} item{items.length !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="divide-y divide-border">
          {items.map((item, index) => (
            <div key={item.cartItemId} className="flex gap-3 p-4">
              <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-muted shrink-0 border border-border">
                {item.product.thumbnailUrl ?? item.product.images[0] ? (
                  <SafeImage src={item.product.thumbnailUrl ?? item.product.images[0]} alt={item.product.name} fill className="object-cover" sizes="56px" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground text-[9px] font-medium px-1 text-center leading-tight">
                    {item.product.name.slice(0, 12)}
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm line-clamp-1">{item.product.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {formatQty(item.config.quantity, item.config.unitLabel)}
                  {item.config.sizeLabel ? ` · ${item.config.sizeLabel}` : ""}
                </p>
                {appliedCoupon && (eligibleIds || eligibleLines) && !isLineEligible(index, item.product.id, { eligibleItemIds: eligibleIds, eligibleLineIndexes: eligibleLines }) && (
                  <p className="text-[11px] text-muted-foreground/80">Not included in the coupon</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {[item.config.paperLabel, item.config.finishLabel, item.config.turnaroundLabel]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <PersonalisationDetails data={item.config.templateData} productSlug={item.product.slug} className="mt-1.5" />
              </div>
              <div className="text-right shrink-0">
                <p className="font-semibold text-sm">{formatPrice(item.totalPrice)}</p>
                <PriceDisplay
                  variant="line"
                  align="end"
                  {...cartLinePrice(item)}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {items.some((i) => personalisationEntries(i.config.templateData).length > 0) && (
        <p className="text-xs text-muted-foreground">
          Please check the spellings above. To change one, remove the item in your{" "}
          <Link href={ROUTES.cart} className="text-primary underline">cart</Link> and add it again from the product page.
        </p>
      )}

      {/* Address + Payment */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border p-4 space-y-2 shadow-sm">
          <div className="flex items-center gap-2">
            <MapPin size={14} className="text-primary shrink-0" />
            <p className="font-semibold text-sm">{address.label} — Delivery</p>
          </div>
          <div className="text-xs text-muted-foreground leading-relaxed pl-5">
            <p className="font-medium text-foreground">{address.fullName}</p>
            <p className="text-foreground/70">{address.phone}</p>
            <p>{address.line1}{address.line2 ? `, ${address.line2}` : ""}</p>
            <p>{address.city}, {address.state} — {address.postalCode}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-border p-4 space-y-2 shadow-sm">
          <div className="flex items-center gap-2">
            <CreditCard size={14} className="text-primary shrink-0" />
            <p className="font-semibold text-sm">Payment Method</p>
          </div>
          <div className="pl-5">
            <p className="text-sm font-medium">{PAYMENT_LABELS[paymentMethod]}</p>
            {paymentMethod === "online" && (
              <p className="text-xs text-muted-foreground mt-0.5">UPI · Card · Net Banking · QR</p>
            )}
          </div>
        </div>
      </div>

      {portal && backButton}

      {portal ? createPortal(summaryBlock, portal) : summaryBlock}

      {isMobile && (
        <StickyCtaBar total={formatPrice(total)} note={barNote}>
          {payButton("w-full h-12", true)}
        </StickyCtaBar>
      )}
    </div>
  );
}
