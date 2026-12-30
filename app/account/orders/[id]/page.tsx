"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2, XCircle, Lock, CreditCard, Download, FileSearch } from "lucide-react";
import { SafeImage } from "@/components/common/SafeImage";
import { cancelSuccessMessage } from "@/features/account/cancelMessage";
import { getOrderById, cancelOrder, downloadReceipt } from "@/lib/api";
import ItemProofPanel from "./ItemProofPanel";
import { AddEmailPrompt } from "@/features/account/AddEmailPrompt";
import { useAuthStore } from "@/features/auth/store";
import { useOrderItemCategorySlugs } from "@/hooks/useOrderItemCategorySlugs";
import { OrderStatusTracker } from "@/features/account/OrderStatusTracker";
import { Separator } from "@/components/ui/separator";
import { ROUTES } from "@/lib/constants/routes";
import { PriceDisplay } from "@/components/common/PriceDisplay";
import { SavingsSummary, savingsFromPricing } from "@/components/common/SavingsSummary";
import { formatPrice } from "@/lib/utils";
import { formatOrderQuantity } from "@/lib/quantity";
import { orderLinePrice } from "@/features/cart/savings";
import { ORDER_STATUS_LABELS, SHIPMENT_STATUS_LABELS } from "@/lib/constants/print-specs";
import { SHIPMENT_STATUS_COLORS } from "@/lib/constants/order-status";
import { loadRazorpay } from "@/lib/razorpay";
import { useOrderPayment } from "@/features/payments/useOrderPayment";
import { PaymentCheckingPanel, PaymentFailurePanel } from "@/features/payments/PaymentPanels";
import { PaymentTimeLeft, useHasExpired } from "@/features/payments/PaymentTimeLeft";
import { cartMatchesOrder } from "@/features/payments/cartMatch";
import { useCartStore } from "@/features/cart/store";
import { RefundNotice } from "@/features/account/RefundNotice";
import { cancelledOutcome } from "@/features/account/orderOutcome";
import { toast } from "sonner";
import type { Order } from "@/types";
import { PersonalisationDetails } from "@/features/cart/PersonalisationDetails";

const CANCELLABLE = new Set(["placed", "confirmed"]);

function ArtworkStatusChip({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    sent_for_approval: { label: "Awaiting Your Approval", className: "text-brand-orange" },
    approved:          { label: "Artwork Approved",        className: "text-success" },
    needs_revision:    { label: "Needs Revision",          className: "text-destructive" },
    none:              { label: "",                        className: "" },
  };
  const entry = map[status];
  if (!entry || !entry.label) return null;
  return <p className={`text-xs font-medium ${entry.className}`}>Artwork: {entry.label}</p>;
}

export default function OrderDetailPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();
  const token   = useAuthStore((s) => s.token);
  const user    = useAuthStore((s) => s.user);

  const [order,       setOrder]       = useState<Order | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [cancelling,  setCancelling]  = useState(false);
  const [downloading, setDownloading] = useState(false);

  const categorySlugs = useOrderItemCategorySlugs(order?.items);

  useEffect(() => {
    if (!token || !id) return;
    getOrderById(id, token)
      .then(setOrder)
      .finally(() => setLoading(false));
  }, [id, token]);

  const handleCancel = useCallback(async () => {
    if (!order || !token) return;
    if (!window.confirm("Are you sure you want to cancel this order?")) return;
    setCancelling(true);
    try {
      const { paymentStatus } = await cancelOrder(order.id, token);
      setOrder((prev) => prev ? { ...prev, status: "cancelled", ...(paymentStatus && { paymentStatus }) } : prev);
      toast.success(cancelSuccessMessage(paymentStatus));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setCancelling(false);
    }
  }, [order, token]);

  const handleDownload = useCallback(async () => {
    if (!order || !token) return;
    setDownloading(true);
    try {
      await downloadReceipt(order.id, token);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not download receipt.");
    } finally {
      setDownloading(false);
    }
  }, [order, token]);

  const expired = useHasExpired(order?.paymentExpiresAt);
  const awaitingPayment = order?.paymentStatus === "awaiting_payment" && !!order.payment?.razorpayOrderId;
  useEffect(() => {
    if (awaitingPayment) void loadRazorpay();
  }, [awaitingPayment]);

  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!token) return;
    const fresh = await getOrderById(id, token).catch(() => null);
    if (fresh) setOrder(fresh);
  }, [id, token]);

  useEffect(() => {
    // The server cancels an unpaid order when its time is up: look again instead of leaving a stale "Pay" on screen.
    if (!expired || !token) return;
    void getOrderById(id, token).then((fresh) => { if (fresh) setOrder(fresh); });
  }, [expired, id, token]);

  const payment = useOrderPayment({
    token,
    userId: user?.id,
    prefill: {
      name: user ? `${user.firstName} ${user.lastName}`.trim() : undefined,
      email: user?.email,
      contact: user?.phone?.replace(/\D/g, "").slice(-10),
    },
    onPaid: (orderId) => {
      // Only the cart that matches this order is cleared: a different cart is someone's other shopping.
      if (order && cartMatchesOrder(useCartStore.getState().items, order)) {
        useCartStore.getState().clearCart();
      }
      toast.success("Payment successful! Order confirmed.");
      router.replace(ROUTES.checkoutConfirmation(orderId));
    },
    onRefund: (_orderId, message) => {
      toast.error(message, { duration: Infinity, closeButton: true });
      void reload();
    },
    onCancelled: () => {
      toast.error("This order was cancelled, so nothing is owed.", { duration: 10000 });
      void reload();
    },
    onDismissed: () => setFailed(true),
  });

  const handleRetryPayment = useCallback(async () => {
    if (!order || !token || payment.isBusy()) return;
    const { razorpayOrderId, razorpayKeyId, amount } = order.payment ?? {};
    if (!razorpayOrderId || !razorpayKeyId) {
      toast.error("Payment details not available. Please contact support.");
      return;
    }
    setFailed(false);
    // The server is asked first: a payment that completed meanwhile must not be paid for again.
    if (await payment.recheck({ id: order.id, orderNumber: order.orderNumber })) return;
    if (!(await loadRazorpay()) || !window.Razorpay) {
      toast.error("Payment gateway failed to load. Please refresh and try again.");
      return;
    }
    payment.pay({
      id: order.id,
      orderNumber: order.orderNumber,
      payment: { razorpayOrderId, razorpayKeyId, amount: amount ?? order.totalAmount },
    });
  }, [order, token, payment]);

  const checkingStage = payment.phase === "still_checking" ? "still_checking" : payment.phase === "checking" || payment.phase === "verifying" ? "checking" : null;
  const retrying = payment.busy;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={26} className="animate-spin text-primary" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="space-y-4">
        <Link href={ROUTES.accountOrders} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft size={14} /> Back to Orders
        </Link>
        <p className="text-muted-foreground">Order not found.</p>
      </div>
    );
  }

  const addr              = order.shippingAddress;
  const p                 = order.pricing;
  const isAwaitingPayment = order.paymentStatus === "awaiting_payment" && !!order.payment?.razorpayOrderId && !expired;
  const paymentTimeEnded = order.paymentStatus === "awaiting_payment" && order.paymentMethod !== "cod" && order.status !== "cancelled" && expired;

  return (
    <div className="space-y-8">
      {/* Back + header */}
      <Link href={ROUTES.accountOrders} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft size={14} /> Back to Orders
      </Link>

      <AddEmailPrompt />

      {cancelledOutcome(order) && <RefundNotice outcome={cancelledOutcome(order)!} />}

      {/* ── Pending payment banner ── */}
      {isAwaitingPayment && (
        <div className="rounded-2xl border border-brand-orange/40 bg-brand-orange/5 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-start gap-3 flex-1">
            <CreditCard size={20} className="text-brand-orange shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-brand-orange">Payment pending</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Your order is saved but payment was not completed.
                Complete payment to confirm your order.
              </p>
              <PaymentTimeLeft expiresAt={order.paymentExpiresAt} />
            </div>
          </div>
          <button
            onClick={handleRetryPayment}
            disabled={retrying}
            className="shrink-0 flex items-center gap-2 h-10 px-5 rounded-xl text-sm font-bold bg-brand-orange text-brand-orange-foreground hover:bg-brand-orange/90 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
          >
            {retrying
              ? <><Loader2 size={14} className="animate-spin" /> {checkingStage ? "Checking payment…" : "Opening…"}</>
              : <><Lock size={14} /> Complete Payment</>
            }
          </button>
        </div>
      )}

      {paymentTimeEnded && !payment.busy && (
        <div data-testid="payment-time-ended" className="rounded-2xl border border-border bg-muted/40 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-start gap-3 flex-1">
            <CreditCard size={20} className="text-muted-foreground shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">The payment time for this order has ended</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                This order will be cancelled automatically and nothing will be charged. If money was debited, it will be refunded.
              </p>
            </div>
          </div>
          <Link href={ROUTES.cart} className="shrink-0 inline-flex items-center justify-center h-10 px-5 rounded-xl text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors">
            Go to your cart
          </Link>
        </div>
      )}

      {checkingStage && (
        <PaymentCheckingPanel
          stage={checkingStage}
          orderNumber={payment.checking?.orderNumber}
          onCheckAgain={payment.checkNow}
          onTryAgain={payment.canRetry ? () => { payment.abandon(); void handleRetryPayment(); } : undefined}
        />
      )}
      {failed && !payment.busy && isAwaitingPayment && (
        <PaymentFailurePanel
          onTryAgain={handleRetryPayment}
          onCheckPayment={() => payment.watch({ id: order.id, orderNumber: order.orderNumber })}
        />
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading font-bold text-2xl">{order.orderNumber}</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Placed on {new Date(order.placedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground border border-border px-3 py-1.5 rounded-lg hover:bg-muted transition-colors disabled:opacity-60"
          >
            {downloading ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
            {downloading ? "Downloading…" : "Receipt PDF"}
          </button>
          {CANCELLABLE.has(order.status) && !isAwaitingPayment && !paymentTimeEnded && (
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="flex items-center gap-1.5 text-xs font-semibold text-destructive border border-destructive/30 px-3 py-1.5 rounded-lg hover:bg-destructive/5 transition-colors disabled:opacity-60"
            >
              {cancelling ? <Loader2 size={12} className="animate-spin" /> : <XCircle size={12} />}
              Cancel Order
            </button>
          )}
        </div>
      </div>

      {/* Status tracker */}
      <div className="p-5 rounded-2xl border border-border bg-card shadow-sm">
        <p className="font-heading font-semibold text-sm mb-5">
          Status: <span className="text-brand-orange">{ORDER_STATUS_LABELS[order.status] ?? order.status}</span>
        </p>
        <OrderStatusTracker currentStatus={order.status} statusHistory={order.statusHistory} />
        {order.estimatedDelivery && order.status !== "delivered" && (
          <p className="text-xs text-muted-foreground mt-4 text-center">
            Estimated delivery:{" "}
            <span className="font-semibold text-foreground">
              {new Date(order.estimatedDelivery).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}
            </span>
          </p>
        )}
      </div>

      {/* Shipment tracking */}
      {(order.courier || order.trackingNumber) && (
        <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
          <div className="px-5 py-3 bg-muted/30 border-b border-border flex items-center justify-between gap-3 flex-wrap">
            <p className="font-heading font-semibold text-sm">Shipment Tracking</p>
            {order.shipmentStatus && (
              <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full ${SHIPMENT_STATUS_COLORS[order.shipmentStatus] ?? "bg-muted text-muted-foreground"}`}>
                {SHIPMENT_STATUS_LABELS[order.shipmentStatus] ?? order.shipmentStatus}
              </span>
            )}
          </div>
          <div className="p-5 space-y-3 text-sm">
            {order.courier && (
              <div className="flex justify-between items-center gap-3">
                <span className="text-muted-foreground">Courier</span>
                <span className="font-medium">{order.courier}</span>
              </div>
            )}
            {order.trackingNumber && (
              <div className="flex justify-between items-center gap-3">
                <span className="text-muted-foreground">Tracking Number</span>
                <span className="font-mono font-medium">{order.trackingNumber}</span>
              </div>
            )}
            {order.trackingUrl ? (
              <a
                href={order.trackingUrl}
                target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 w-full h-10 rounded-xl text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors mt-1"
              >
                Track your package <ExternalLink size={14} />
              </a>
            ) : (
              <p className="text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2.5 mt-1">
                Tracking updates aren&apos;t available for this courier — you&apos;ll be notified as soon as it&apos;s delivered.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Artwork pending action banner */}
      {order.status === "artwork_pending" && (
        <div className="rounded-2xl border border-brand-orange/40 bg-brand-orange/5 p-4 flex items-start gap-3">
          <FileSearch size={20} className="text-brand-orange shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm text-brand-orange">Action required: Review your artwork proof</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              We&apos;ve prepared artwork proofs for your order. Check your email or WhatsApp for the approval link.
              Printing will begin once you approve.
            </p>
          </div>
        </div>
      )}

      {/* Items */}
      <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="px-5 py-3 bg-muted/30 border-b border-border">
          <p className="font-heading font-semibold text-sm">
            {order.items.length} item{order.items.length !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="divide-y divide-border">
          {order.items.map((item) => {
            const categorySlug = categorySlugs[item.productSlug];
            return (
              <div key={item.id}>
              <div className="flex gap-4 p-5">
                <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-muted border border-border shrink-0">
                  {item.thumbnailUrl ? (
                    <SafeImage src={item.thumbnailUrl} alt={item.productName} fill className="object-cover" sizes="64px" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[9px] text-muted-foreground font-medium px-1 text-center leading-tight">
                      {item.productName.slice(0, 12)}
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  {categorySlug ? (
                    <Link
                      href={ROUTES.product(categorySlug, item.productSlug)}
                      className="font-semibold text-sm hover:text-primary transition-colors line-clamp-1"
                    >
                      {item.productName}
                    </Link>
                  ) : (
                    <p className="font-semibold text-sm line-clamp-1">
                      {item.productName}
                      {categorySlug === null && (
                        <span className="block text-[10px] font-normal text-muted-foreground">
                          No longer available
                        </span>
                      )}
                    </p>
                  )}
                  <div className="text-xs text-muted-foreground mt-1 space-y-0.5">
                    {(() => {
                      const specLine = [item.sizeLabel, item.paperLabel, item.finishLabel].filter(
                        (v): v is string => Boolean(v)
                      );
                      return specLine.length > 0 ? <p>{specLine.join(" · ")}</p> : null;
                    })()}
                    <p>
                      {item.sides
                        ? `${item.sides.toLowerCase().includes("double") ? "Double-sided" : "Single-sided"} · `
                        : ""}
                      {formatOrderQuantity(item.quantity, item.packSize, item.unitLabel)}
                    </p>
                    <p>{item.turnaroundLabel}</p>
                    {item.artworkStatus && item.artworkStatus !== "none" && (
                      <ArtworkStatusChip status={item.artworkStatus} />
                    )}
                    <PersonalisationDetails data={item.templateData} productSlug={item.productSlug} />
                  </div>
                </div>
                <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                  <p className="font-semibold text-sm">{formatPrice(item.totalPrice)}</p>
                  <PriceDisplay
                    variant="line"
                    align="end"
                    {...orderLinePrice(item)}
                  />
                  {order.status === "delivered" && (
                    item.canReview ? (
                      <Link
                        href={`/account/orders/${order.id}/review?productSlug=${encodeURIComponent(item.productSlug)}&product=${encodeURIComponent(item.productName)}&orderId=${order.id}`}
                        className="text-[10px] font-semibold text-primary border border-primary/30 px-2 py-1 rounded-lg hover:bg-primary/5 transition-colors whitespace-nowrap"
                      >
                        ★ Write a Review
                      </Link>
                    ) : (
                      <p className="text-[10px] text-muted-foreground whitespace-nowrap">Already reviewed</p>
                    )
                  )}
                </div>
              </div>
              <ItemProofPanel
                orderId={order.id}
                itemId={item.id}
                artworkStatus={item.artworkStatus ?? "none"}
              />
              </div>
            );
          })}
        </div>
      </div>

      {/* Pricing + address + payment */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Price breakdown */}
        <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
          <div className="px-5 py-3 bg-muted/30 border-b border-border">
            <p className="font-heading font-semibold text-sm">Price Breakdown</p>
          </div>
          <div className="p-5 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Items subtotal</span>
              <span className="font-medium">{formatPrice(p.subtotal)}</span>
            </div>
            {p.discountAmount > 0 && (
              <div className="flex justify-between text-success">
                <span className="font-medium">
                  Coupon {p.couponCode ? `(${p.couponCode})` : "discount"}
                </span>
                <span className="font-semibold">−{formatPrice(p.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Shipping</span>
              <span className={p.shippingCost === 0 ? "text-success font-medium" : "font-medium"}>
                {p.shippingCost === 0 ? "Free" : formatPrice(p.shippingCost)}
              </span>
            </div>
            <Separator />
            <SavingsSummary savings={savingsFromPricing(p)} variant="inline" />
            <div className="flex justify-between font-heading font-bold text-base">
              <span>Total</span>
              <span>{formatPrice(p.totalAmount)}</span>
            </div>
            <p className="text-[11px] text-muted-foreground text-right">
              Inclusive of GST: {formatPrice(p.gstAmount)}
            </p>
            <p className="text-xs text-muted-foreground pt-1">
              {order.paymentMethod === "cod"
                ? "Cash on Delivery"
                : "Online payment via Razorpay"}
              {order.paymentStatus === "paid" && <span className="text-success ml-1.5 font-medium">· Paid</span>}
              {order.paymentStatus === "awaiting_payment" && <span className="text-brand-orange ml-1.5 font-medium">· Payment pending</span>}
              {order.paymentStatus === "refund_pending" && <span className="text-destructive ml-1.5 font-medium">· Refund pending</span>}
              {order.paymentStatus === "refunded" && <span className="text-destructive ml-1.5 font-medium">· Refunded</span>}
            </p>
          </div>
        </div>

        {/* Shipping address */}
        <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
          <div className="px-5 py-3 bg-muted/30 border-b border-border">
            <p className="font-heading font-semibold text-sm">Shipping Address</p>
          </div>
          <div className="p-5 text-sm text-muted-foreground leading-relaxed">
            <p className="font-semibold text-foreground">{addr.fullName}</p>
            <p className="text-foreground/70">{addr.phone}</p>
            <p className="mt-1">{addr.line1}{addr.line2 ? `, ${addr.line2}` : ""}</p>
            <p>{addr.city}, {addr.state} — {addr.postalCode}</p>
            <p>{addr.country}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
