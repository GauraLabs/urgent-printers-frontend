"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShoppingBag } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useOrderPayment, type PayableOrder } from "@/features/payments/useOrderPayment";
import { PaymentCheckingPanel, PaymentFailurePanel, PaymentNoticePanel } from "@/features/payments/PaymentPanels";
import { cartMatchesOrder } from "@/features/payments/cartMatch";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/common/EmptyState";
import { CheckoutStepper, type CheckoutStep } from "@/features/checkout/CheckoutStepper";
import { AddressStep } from "@/features/checkout/AddressStep";
import { PaymentStep, type PaymentMethod } from "@/features/checkout/PaymentStep";
import { ReviewStep } from "@/features/checkout/ReviewStep";
import { useCartStore } from "@/features/cart/store";
import { useAuthStore } from "@/features/auth/store";
import { ApiError, NetworkError, ResponseHandlingError } from "@/lib/api/client";
import { getPreviousPaymentInfo, getRecentDuplicateInfo, type RecentDuplicateInfo } from "@/lib/api/orders";
import { getMe } from "@/lib/api/auth";
import { createOrder, previewOrder, getOrderById, isPriceChangedError, isQuantityLimitError, isCodUnavailableError, getCart, getSiteStatus } from "@/lib/api";
import { revalidateAppliedCoupon } from "@/features/cart/couponRevalidation";
import { buildClientPricing } from "./clientPricing";
import { computeReviewPricing } from "./reviewPricing";
import { resolveCod, codBlockApplies, type ServerCodBlock } from "./cod";
import { applyPreviewPrices, pricesDiffer } from "./repricing";
import { useStorefront } from "@/features/site-status/StorefrontUpdates";
import type { SiteStatus } from "@/lib/api/siteStatus";
import { isCheckoutInProgressError, isCouponRateLimitedError, isInfrastructureFailure } from "@/lib/api/errorClassification";
import { estimateOrderTotal } from "@/lib/constants/shipping";
import { STEP_HEADING_ID } from "./stepHeading";
import { getStockError, type StockError } from "@/lib/api/stockErrors";
import { useCartStockStates, hasStockIssues } from "@/features/cart/stock";
import { showPersonalisationError, describePersonalisationError, type PersonalisationNotice } from "@/features/cart/personalisationToast";
import { trackConnectivity } from "@/features/site-status/trackConnectivity";
import { OrderSummaryEstimate } from "@/features/checkout/OrderSummaryEstimate";
import { AddEmailPrompt, type SavePendingEmail } from "@/features/account/AddEmailPrompt";
import { ROUTES } from "@/lib/constants/routes";
import { loadRazorpay } from "@/lib/razorpay";
import type { Address, OrderPreview, CreateOrderRequest, ClientPricing } from "@/types";

// Only these answers prove no order was created; anything else (408/425/429, 5xx, ...) may have succeeded.
const DEFINITIVE_ERROR_STATUSES: ReadonlySet<number> = new Set([400, 401, 403, 404, 409, 422]);
const IN_PROGRESS_COOLDOWN_MS = 3000;
export const PREVIEW_OFFLINE_MESSAGE = "Couldn't confirm the latest price — check your connection and tap Retry.";

const STEP_QUERY: Record<CheckoutStep, string> = { 1: "", 2: "?step=payment", 3: "?step=review" };

function stepFromSearch(search: string): CheckoutStep {
  const value = new URLSearchParams(search).get("step");
  return value === "payment" ? 2 : value === "review" ? 3 : 1;
}

function stepUrl(step: CheckoutStep): string {
  return `${ROUTES.checkout}${STEP_QUERY[step]}`;
}

function payableOrder(order: Awaited<ReturnType<typeof createOrder>>): PayableOrder | null {
  const p = order.payment;
  if (!p?.razorpayOrderId || !p.razorpayKeyId) return null;
  return { id: order.id, orderNumber: order.orderNumber, payment: { razorpayOrderId: p.razorpayOrderId, razorpayKeyId: p.razorpayKeyId, amount: p.amount } };
}

const STOCK_TOAST_ID = "cart-stock";

function isInvalidOrderTotalError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 422 && err.code === "invalid_order_total";
}

// Keep whatever Next stored on the current entry (__NA, the router tree): dropping it makes Next's popstate reload the page.
function entryState(step: CheckoutStep): Record<string, unknown> {
  const current = window.history.state as Record<string, unknown> | null;
  return { ...current, checkoutStep: step };
}

function couponSignature(coupon: { code: string; discountAmount: number } | null): string {
  return coupon ? `${coupon.code}|${coupon.discountAmount}` : "";
}

function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

type PartialAddress = Omit<Address, "id" | "userId" | "isDefault">;

interface CheckoutPageClientProps {
  siteStatus: SiteStatus;
}

export function CheckoutPageClient({ siteStatus }: CheckoutPageClientProps) {
  const router = useRouter();

  const items            = useCartStore((s) => s.items);
  const hasUnavailable   = useCartStore((s) => s.items.some((i) => s.unavailableIds.includes(i.cartItemId)));
  const hasStockIssue    = hasStockIssues(useCartStockStates());
  const appliedCoupon    = useCartStore((s) => s.appliedCoupon);
  const clearCart        = useCartStore((s) => s.clearCart);
  const setAppliedCoupon = useCartStore((s) => s.setAppliedCoupon);
  const setItems         = useCartStore((s) => s.setItems);

  const [step,           setStep]           = useState<CheckoutStep>(1);
  const stepRef = useRef<CheckoutStep>(1);
  stepRef.current = step;
  const stepperRef = useRef<HTMLDivElement>(null);
  const [summaryEl, setSummaryEl] = useState<HTMLElement | null>(null);
  const [address,        setAddress]        = useState<PartialAddress | null>(null);
  const [paymentMethod,  setPaymentMethod]  = useState<PaymentMethod>("online");
  const accountPhone = useAuthStore((s) => s.user?.phone);
  const whatsappEnabled = useAuthStore((s) => s.user?.whatsappOptIn);
  const whatsappOptedOutAt = useAuthStore((s) => s.user?.whatsappOptedOutAt);
  const [whatsappRequested, setWhatsappRequested] = useState(false);
  const [isPlacing,      setIsPlacing]      = useState(false);
  const [preview,        setPreview]        = useState<OrderPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError,   setPreviewError]   = useState<string | null>(null);
  // The server definitively refused the total (422 invalid_order_total): Pay stays off until a coupon/cart change re-previews.
  const [previewRejected, setPreviewRejected] = useState(false);
  // 429 coupon_rate_limited on preview/create: the coupon stays, Pay waits until a Retry succeeds or the coupon is removed.
  const [previewRateLimited, setPreviewRateLimited] = useState(false);
  // Only the newest preview may write state, so a slow older one can never overwrite a newer coupon's.
  const previewSeqRef = useRef(0);
  const orderDoneRef = useRef(false);
  // The coupon (code|discount) the newest preview request was built with, to spot a background change.
  const previewCouponRef = useRef("");
  // True from entering step 3 until its own preview request starts, so the drift check stays out of the way.
  const settlingRef = useRef(false);
  const autoRepreviewsRef = useRef(0);
  const [priceNotice,    setPriceNotice]    = useState<string | null>(null);
  const [personalisationNotice, setPersonalisationNotice] = useState<PersonalisationNotice | null>(null);
  const streamedStatus = useStorefront()?.status;
  const [codRefresh, setCodRefresh] = useState<{ source: SiteStatus; cod: SiteStatus["cod"] } | null>(null);
  const liveStatus = streamedStatus ?? siteStatus;
  const currentCod = codRefresh?.source === liveStatus ? codRefresh.cod : liveStatus.cod;
  const [codNotice,      setCodNotice]      = useState<string | null>(null);
  // Set when the server rejected COD on create. Cleared by a fresh preview, a changed
  // COD config, or re-entering the payment step, so a failed refresh can't strand it.
  const [serverCodBlock, setServerCodBlock] = useState<ServerCodBlock | null>(null);

  // Set when Razorpay's window was closed unpaid: the inline panel offers Try again / COD / Edit.
  const [paymentFailure, setPaymentFailure] = useState<{ orderId: string; orderNumber: string } | null>(null);
  const [duplicate, setDuplicate] = useState<RecentDuplicateInfo | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);

  const cod = useMemo(() => {
    let estimate: number | null = null;
    try {
      estimate = buildClientPricing(items, appliedCoupon)?.total ?? null;
    } catch {
      estimate = null;
    }
    const base = resolveCod(currentCod, estimate, preview);
    if (codBlockApplies(serverCodBlock, currentCod) && !base.reason) {
      return { available: false, reason: serverCodBlock.reason };
    }
    return base;
  }, [currentCod, items, appliedCoupon, preview, serverCodBlock]);

  // Only an authoritative signal flips the customer's choice: a settled preview
  // (or the 422 path). Before that, the client estimate just drives the card's
  // disabled hint. Adjusted during render (React's derived-state pattern) so a
  // request never goes out with a stale "cod".
  if (paymentMethod === "cod" && !cod.available && preview !== null && !previewLoading) {
    setPaymentMethod("online");
    setCodNotice(`${cod.reason ?? "Cash on Delivery is unavailable"}. We switched you to online payment.`);
  }

  useEffect(() => {
    if (step === 3 && codNotice) toast(codNotice);
  }, [step, codNotice]);

  const buildRequest = useCallback((addr: PartialAddress): CreateOrderRequest => ({
    items: items.map((item) => ({
      productId:       item.product.id,
      productSlug:     item.product.slug,
      productName:     item.product.name,
      categoryName:    item.product.categoryName || undefined,
      thumbnailUrl:    item.product.thumbnailUrl ?? item.product.images[0],
      sizeId:          item.config.sizeId,
      sizeLabel:       item.config.sizeLabel,
      paperId:         item.config.paperId,
      paperLabel:      item.config.paperLabel,
      finishId:        item.config.finishId,
      finishLabel:     item.config.finishLabel,
      sides:           item.config.sides,
      quantity:        item.config.quantity,
      turnaroundId:    item.config.turnaroundId,
      turnaroundLabel: item.config.turnaroundLabel,
      artworkFileKey:  item.config.artworkFileKey,
      templateData:    item.config.templateData,
    })),
    shippingAddress: addr,
    paymentMethod:   paymentMethod,
    couponCode:      appliedCoupon?.code || undefined,
  }), [items, appliedCoupon, paymentMethod]);

  const runPreviewRef = useRef<typeof runPreview>(runPreview);

  const addressRef = useRef<PartialAddress | null>(null);
  addressRef.current = address;
  const paymentMethodRef = useRef<PaymentMethod>(paymentMethod);
  paymentMethodRef.current = paymentMethod;

  const estimatedTotal = useMemo(
    () => estimateOrderTotal(items.reduce((sum, i) => sum + i.totalPrice, 0), appliedCoupon?.discountAmount ?? 0).total,
    [items, appliedCoupon]
  );

  // Each step owns a history entry (/checkout, ?step=payment, ?step=review) so the phone's Back walks the steps.
  function pushStepEntry(next: CheckoutStep) {
    window.history.pushState(entryState(next), "", stepUrl(next));
  }

  function handleAddressNext(addr: PartialAddress) {
    setAddress(addr);
    setPreview(null);
    setServerCodBlock(null);
    setStep(2);
    stepRef.current = 2;
    pushStepEntry(2);
  }

  function handlePaymentNext(requested: PaymentMethod) {
    enterReview(requested);
    pushStepEntry(3);
  }

  // Shared by the Review button and a browser Forward onto step 3: same coupon recheck + authoritative preview.
  function enterReview(requested: PaymentMethod) {
    const method: PaymentMethod = requested === "cod" && !cod.available ? "online" : requested;
    setPaymentMethod(method);
    setCodNotice(null);
    setStep(3);
    stepRef.current = 3;

    const token = useAuthStore.getState().token;
    if (!token || !address) {
      setPreviewLoading(false);
      return;
    }

    // Pay is held (previewLoading) from this instant, through the coupon recheck, until a preview settles.
    const seq = ++previewSeqRef.current;
    autoRepreviewsRef.current = 0;
    settlingRef.current = true;
    setPreview(null);
    setPreviewError(null);
    setPreviewRejected(false);
    setPreviewRateLimited(false);
    setPriceNotice(null);
    setPreviewLoading(true);
    void (async () => {
      try {
        // Re-check the coupon first so the preview and the review match what the server will accept.
        if ((await revalidateAppliedCoupon(token, { force: true })) === "removed") await new Promise((r) => setTimeout(r, 0));
      } catch {
        // The preview below re-checks the coupon anyway.
      }
      settlingRef.current = false;
      if (seq !== previewSeqRef.current) return;
      if (stepRef.current !== 3) {
        setPreviewLoading(false);
        return;
      }
      void runPreviewRef.current(address, token, "Totals below use the latest prices. Review them before placing your order.", false, true);
    })();
  }

  // Fetches the authoritative preview and, if its line prices differ from the
  // cart (a sale window opened/closed since the item was added), adopts them
  // and shows `noticeIfChanged`. Returns the preview so callers can chain.
  async function runPreview(
    addr: PartialAddress,
    token: string,
    noticeIfChanged: string,
    forceNotice = false,
    reviewStep = false
  ): Promise<OrderPreview | null> {
    const seq = ++previewSeqRef.current;
    const isCurrent = () => seq === previewSeqRef.current;
    previewCouponRef.current = couponSignature(useCartStore.getState().appliedCoupon);
    setPreviewLoading(true);
    setPersonalisationNotice(null);
    try {
      const request = buildRequest(addr);
      let clientPricing: ClientPricing | null = null;
      if (reviewStep) {
        try {
          clientPricing = buildClientPricing(items, appliedCoupon);
        } catch {
          clientPricing = null;
        }
      }
      const result = await trackConnectivity(
        previewOrder(clientPricing ? { ...request, clientPricing } : request, token)
      );
      if (!isCurrent()) return result;
      setPreview(result);
      setServerCodBlock(null);
      setPreviewError(null);
      setPreviewRejected(false);
    setPreviewRateLimited(false);
      if (pricesDiffer(items, result)) {
        setItems(applyPreviewPrices(items, result));
        setPriceNotice(noticeIfChanged);
      } else if (forceNotice) {
        setPriceNotice(noticeIfChanged);
      }
      return result;
    } catch (err) {
      if (!isCurrent()) return null;
      if (isQuantityLimitError(err)) {
        void sendBackToCart(err, token);
      }
      const stockError = getStockError(err);
      if (stockError) {
        setPreview(null);
        void sendBackToCartForStock(stockError, token);
        return null;
      }
      if (isCouponRateLimitedError(err)) {
        setPreview(null);
        setPreviewRateLimited(true);
        setPreviewError(err.message);
        return null;
      }
      if (isInvalidOrderTotalError(err)) {
        setPreview(null);
        setPreviewRejected(true);
        setPreviewError(err instanceof Error ? `${err.message.replace(/\.?$/, ".")}` : "This order's total is not valid.");
        return null;
      }
      setPreviewRejected(false);
    setPreviewRateLimited(false);
      const personalisation = describePersonalisationError(err, items);
      if (personalisation) {
        setPersonalisationNotice(personalisation);
        setPreviewError(null);
        return null;
      }
      setPreviewError(
        isInfrastructureFailure(err)
          ? PREVIEW_OFFLINE_MESSAGE
          : err instanceof Error ? `${err.message.replace(/\.?$/, ".")}` : "Could not compute pricing."
      );
      return null;
    } finally {
      if (isCurrent()) setPreviewLoading(false);
    }
  }

  runPreviewRef.current = runPreview;
  const enterReviewRef = useRef(enterReview);
  enterReviewRef.current = enterReview;

  // A coupon was applied or removed on the review step: supersede any in-flight preview, hold Pay
  // (previewLoading) and re-run the authoritative preview once the render with the new coupon is committed
  // (buildRequest closes over appliedCoupon, hence the deferred call through runPreviewRef).
  const handleCouponChanged = useCallback(() => {
    const seq = ++previewSeqRef.current;
    previewCouponRef.current = couponSignature(useCartStore.getState().appliedCoupon);
    setPreview(null);
    setPreviewError(null);
    setPreviewRejected(false);
    setPreviewRateLimited(false);
    setPriceNotice(null);
    setPreviewLoading(true);
    setTimeout(() => {
      if (seq !== previewSeqRef.current) return;
      const token = useAuthStore.getState().token;
      const addr = addressRef.current;
      if (stepRef.current !== 3 || !addr || !token) {
        setPreviewLoading(false);
        return;
      }
      void runPreviewRef.current(addr, token, "Totals below use the latest prices. Review them before placing your order.", false, true);
    }, 0);
  }, []);

  // The cart's background coupon revalidation can change or drop the coupon while the review is open.
  // When it no longer matches what the current preview was built with, re-preview (Pay is held meanwhile).
  // Never mid-placement; the isPlacing dependency re-checks once placing ends. Capped so a coupon/price
  // feedback loop cannot spin.
  useEffect(() => {
    if (step !== 3 || isPlacing || inFlightRef.current || settlingRef.current || orderDoneRef.current) return;
    if (previewCouponRef.current === couponSignature(appliedCoupon)) return;
    if (autoRepreviewsRef.current >= 3) return;
    autoRepreviewsRef.current++;
    handleCouponChanged();
  }, [step, isPlacing, appliedCoupon, handleCouponChanged]);

  // Leaving step 3 abandons its preview; nothing may keep Pay held behind it.
  function leaveReview() {
    previewSeqRef.current++;
    setPaymentFailure(null);
    settlingRef.current = false;
    setPreviewLoading(false);
    setServerCodBlock(null);
  }

  const retryPreview = useCallback(() => {
    const token = useAuthStore.getState().token;
    if (!token || !address) return;
    void runPreviewRef.current(address, token, "Totals below use the latest prices. Review them before placing your order.", false, true);
  }, [address]);

  const retryPreviewRef = useRef(retryPreview);
  retryPreviewRef.current = retryPreview;
  const needsRetryRef = useRef(false);
  needsRetryRef.current = step === 3 && previewError !== null && !previewLoading && !isPlacing;

  useEffect(() => {
    function onOnline() {
      if (needsRetryRef.current) retryPreviewRef.current();
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // A stale cart line outside its allowed range: pull the server's clamped cart,
  // then explain on the cart page rather than failing the checkout.
  async function sendBackToCart(err: unknown, token: string) {
    try {
      const lines = await getCart(token);
      setItems(lines);
      useCartStore.getState().applyStockFromLines(lines);
    } catch {
      // The cart page still shows the local lines.
    }
    toast.error(err instanceof Error ? err.message : "Please adjust the quantity in your cart.");
    router.push(ROUTES.cart);
  }

  // Stock ran out (or fell below the cart quantity) since the customer last saw the cart: record
  // what the server reported, refresh the lines, and explain on the cart page.
  async function sendBackToCartForStock(stock: StockError, token: string) {
    const store = useCartStore.getState();
    if (stock.productId) {
      store.setProductStock(stock.productId, { inStock: !stock.outOfStock, available: stock.available });
    }
    try {
      const lines = await getCart(token);
      setItems(lines);
      useCartStore.getState().applyStockFromLines(lines);
    } catch {
      // The cart page still shows the local lines and the stock just recorded.
    }
    toast.error(stock.message, { id: STOCK_TOAST_ID });
    router.push(ROUTES.cart);
  }

  // Checkout recorded the opt-in server-side; pull the user so the stale store can't later revoke it.
  function refreshConsent(token: string) {
    void getMe(token).then((fresh) => {
      const current = useAuthStore.getState().user;
      if (fresh) useAuthStore.getState().setUser({ ...fresh, phone: current?.phone }, token);
    });
  }

  function finishOrder(orderId: string) {
    orderDoneRef.current = true;
    clearCart();
    setAppliedCoupon(null);
    toast.success("Order placed successfully!");
    router.replace(ROUTES.checkoutConfirmation(orderId));
  }

  // Entry URL: a deep link/reload on ?step=... has no address in memory, so it falls back to step 1 and the
  // URL is corrected. Every entry we own carries checkoutStep so on-page Back can use history.back().
  useEffect(() => {
    const landedOn = stepFromSearch(window.location.search);
    window.history.replaceState(
      entryState(1),
      "",
      landedOn === 1 ? window.location.pathname + window.location.search : stepUrl(1)
    );
  }, []);

  // Browser Back/Forward between steps. Refs hold the latest closures; the listener is registered once.
  useEffect(() => {
    function onPopState() {
      if (window.location.pathname !== ROUTES.checkout || orderDoneRef.current) return;
      const target = stepFromSearch(window.location.search);
      const current = stepRef.current;
      if (inFlightRef.current) {
        // An order is being placed (or Razorpay is open): stay on the step and restore its history entry.
        if (target !== current) window.history.pushState(entryState(current), "", stepUrl(current));
        return;
      }
      if (target === current) return;
      if (target > 1 && !addressRef.current) {
        stepRef.current = 1;
        setStep(1);
        window.history.replaceState(entryState(1), "", stepUrl(1));
        return;
      }
      if (current === 3) leaveReview();
      if (current === 1) {
        setPreview(null);
        setServerCodBlock(null);
      }
      if (target === 3) {
        enterReviewRef.current(paymentMethodRef.current);
        return;
      }
      stepRef.current = target;
      setStep(target);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // On-page Back: step back through the history entry we pushed (no extra entries); replace as a fallback.
  function goBack(from: 2 | 3) {
    const state = window.history.state as { checkoutStep?: number } | null;
    if (state?.checkoutStep === from) {
      window.history.back();
      return;
    }
    const previous: CheckoutStep = from === 3 ? 2 : 1;
    if (from === 3) leaveReview();
    stepRef.current = previous;
    setStep(previous);
    window.history.replaceState(entryState(previous), "", stepUrl(previous));
  }

  // Every step change shows that step's top (stepper + heading below the sticky header, above the optional
  // email card) and moves focus to its heading for screen readers.
  const shownStepRef = useRef<CheckoutStep>(1);
  useEffect(() => {
    if (shownStepRef.current === step) return;
    shownStepRef.current = step;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    // After a frame, so a browser scroll restoration on Back/Forward cannot land on top of it.
    const frame = requestAnimationFrame(() => {
      stepperRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion ? "instant" : "smooth" });
      document.getElementById(STEP_HEADING_ID)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  // Steps share one URL path, so the browser's saved scroll offset means nothing between them.
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useEffect(() => {
    if (step === 3 && paymentMethod === "online") void loadRazorpay();
  }, [step, paymentMethod]);

  // An unavailable line would be rejected at order creation; send the customer to remove it first.
  useEffect(() => {
    if (!hasUnavailable) return;
    toast.error("An item in your cart is no longer available. Please remove it to continue.");
    router.replace(ROUTES.cart);
  }, [hasUnavailable, router]);

  // A line the cart already knows is out of stock (or over what is left) would be rejected at order creation.
  useEffect(() => {
    if (!hasStockIssue) return;
    toast.error("Some items in your cart are out of stock or low on stock. Please update your cart to continue.", { id: STOCK_TOAST_ID });
    router.replace(ROUTES.cart);
  }, [hasStockIssue, router]);

  // One Idempotency-Key per distinct request body. It is kept while the outcome is unknown
  // (lost connection, 5xx, 408/425/429, request still in progress) and through the whole payment
  // flow; it is dropped at a terminal state (payment handler/dismiss/failure, a definitive
  // 400/401/403/404/409/422 answer). A changed body (address, payment, coupon, cart, re-previewed
  // total) always gets a fresh key.
  const idempotencyRef = useRef<{ key: string; fingerprint: string; confirmedDuplicate?: true } | null>(null);
  // Synchronous guard: state updates are async, so a double tap could otherwise start two attempts.
  const inFlightRef = useRef(false);
  const savePendingEmailRef = useRef<SavePendingEmail | null>(null);

  function release(keepKey = false) {
    if (!keepKey) idempotencyRef.current = null;
    inFlightRef.current = false;
    setIsPlacing(false);
  }

  const confirmDuplicateRef = useRef(false);
  // The order this page created, so a payment that settles later clears the cart only when it is this one's.
  const createdOrderIdRef = useRef<string | null>(null);
  const authUser = useAuthStore((s) => s.user);
  const authToken = useAuthStore((s) => s.token);

  const payment = useOrderPayment({
    token: authToken,
    userId: authUser?.id,
    prefill: {
      name: authUser ? `${authUser.firstName} ${authUser.lastName}`.trim() : undefined,
      email: authUser?.email,
      contact: authUser?.phone?.replace(/\D/g, "").slice(-10),
    },
    onPaid: (orderId) => { void finishPaid(orderId); },
    onRefund: (orderId, message) => {
      idempotencyRef.current = null;
      toast.error(message, { duration: Infinity, closeButton: true });
      release();
      router.replace(ROUTES.accountOrder(orderId));
    },
    onCancelled: () => {
      idempotencyRef.current = null;
      toast.error("This order was cancelled, so nothing is owed. You can place it again.", { duration: 10000 });
      release();
    },
    onPaymentReceived: () => setPaymentFailure(null),
    onDismissed: (order) => {
      // Not paid, and not guessed at: Pay unlocks, the order stays saved, and a fresh request lets the server reuse it.
      idempotencyRef.current = null;
      release();
      setPaymentFailure({ orderId: order.id, orderNumber: order.orderNumber });
    },
  });

  async function finishPaid(orderId: string) {
    idempotencyRef.current = null;
    if (createdOrderIdRef.current === orderId) {
      finishOrder(orderId);
      return;
    }
    // A payment resumed after a reload: only an order that matches this cart may clear it.
    const token = useAuthStore.getState().token;
    const paid = token ? await getOrderById(orderId, token) : null;
    orderDoneRef.current = true;
    if (paid && cartMatchesOrder(useCartStore.getState().items, paid)) {
      clearCart();
      setAppliedCoupon(null);
    }
    toast.success("Order placed successfully!");
    router.replace(ROUTES.checkoutConfirmation(orderId));
  }

  const cooldownUntilRef = useRef(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
  }, []);

  async function handlePlaceOrder(recheckOrder?: { orderId: string; orderNumber: string }) {
    if (!address || hasUnavailable || hasStockIssue || inFlightRef.current || payment.isBusy() || Date.now() < cooldownUntilRef.current) return;
    const token = useAuthStore.getState().token;
    if (!token) {
      toast.error("Session expired. Please sign in again.");
      router.replace(`${ROUTES.login}?redirect=${encodeURIComponent(ROUTES.checkout)}`);
      return;
    }

    inFlightRef.current = true;
    setIsPlacing(true);
    setPaymentFailure(null);
    setPaymentNotice(null);
    // Read once per attempt: a later, unrelated order must meet the server's duplicate guard again.
    const confirmDuplicate = confirmDuplicateRef.current || idempotencyRef.current?.confirmedDuplicate === true;
    confirmDuplicateRef.current = false;

    try {
      // The server is asked first: a payment that completed in the meantime must not be paid for again.
      if (recheckOrder && (await payment.recheck({ id: recheckOrder.orderId, orderNumber: recheckOrder.orderNumber }))) return;

      if (liveStatus.orders_halted) {
        toast.error(liveStatus.message ?? "Orders are temporarily paused.");
        release();
        return;
      }

      // Make sure the gateway can open before an order exists, so a blocked script never leaves an unpaid order.
      if (paymentMethod === "online" && !(await loadRazorpay())) {
        toast.error("Payment gateway failed to load. Please refresh the page and try again.");
        release();
        return;
      }

      // Best-effort and time-boxed; never blocks or fails the order (COD and online share this path).
      await savePendingEmailRef.current?.();

      // The disabled CTA is a UX nicety only — this call still goes to the
      // real API, so a halted incident (503, error_code "orders_halted")
      // is still enforced server-side. expectedTotal is the total the customer
      // is looking at; if the server's price differs it answers 409
      // price_changed and creates nothing, so we re-preview and ask again.
      const orderRequest: CreateOrderRequest = {
        ...buildRequest(address),
        ...(accountPhone && !whatsappEnabled && whatsappRequested && { whatsappOptIn: true }),
        ...(confirmDuplicate && { confirmDuplicate: true as const }),
        // The exact total on screen (server preview, or the estimate when the preview failed), so any
        // difference at the server is a 409 re-preview rather than an unseen charge.
        expectedTotal: computeReviewPricing(items, appliedCoupon, preview).total,
      };
      const fingerprint = JSON.stringify(orderRequest);
      const sentWhatsappOptIn = orderRequest.whatsappOptIn === true;
      if (idempotencyRef.current?.fingerprint !== fingerprint) {
        idempotencyRef.current = { key: newIdempotencyKey(), fingerprint, ...(confirmDuplicate && { confirmedDuplicate: true as const }) };
      }
      let order: Awaited<ReturnType<typeof createOrder>>;
      try {
        order = await trackConnectivity(
          createOrder(orderRequest, token, { idempotencyKey: idempotencyRef.current.key })
        );
      } catch (err) {
        const previous = getPreviousPaymentInfo(err);
        if (previous) {
          idempotencyRef.current = null;
          if (previous.kind === "completed") {
            release();
            createdOrderIdRef.current = null;
            await finishPaid(previous.orderId);
          } else if (previous.kind === "unknown") {
            // The server refused to create a second order while unsure, so nothing was created: Pay stays usable.
            release();
            setPaymentNotice("We couldn't check your earlier payment. Please try again in a moment.");
          } else {
            // Still with the bank: check that order, keep Pay locked.
            release();
            payment.watch({ id: previous.orderId, orderNumber: previous.orderNumber });
          }
          return;
        }
        const duplicateOrder = getRecentDuplicateInfo(err);
        if (duplicateOrder) {
          idempotencyRef.current = null;
          release();
          setDuplicate(duplicateOrder);
          return;
        }
        if (err instanceof ApiError && err.code === "idempotency_request_in_progress") {
          // The first attempt is still running server-side: same key, and no new tap until the cooldown ends.
          toast.error("Your order is still being processed — please wait a moment.", { duration: IN_PROGRESS_COOLDOWN_MS });
          cooldownUntilRef.current = Date.now() + IN_PROGRESS_COOLDOWN_MS;
          cooldownTimerRef.current = setTimeout(() => {
            cooldownTimerRef.current = null;
            release(true);
          }, IN_PROGRESS_COOLDOWN_MS);
          return;
        }
        if (isCheckoutInProgressError(err)) {
          // Another checkout for this customer is running; retryable, so Pay stays usable.
          release(true);
          setPaymentNotice(err instanceof Error && err.message ? err.message : "Your checkout is already in progress. Please try again in a moment.");
          return;
        }
        if (err instanceof ResponseHandlingError) {
          // The server answered 2xx, so the order very likely exists; keep the key so a blind retry replays it, never duplicates it.
          toast.error("We couldn't read the reply for your order. Tap Pay again — it's the same order, so you won't be charged twice.", {
            duration: 15000,
          });
          release(true);
          return;
        }
        if (err instanceof ApiError) {
          if (DEFINITIVE_ERROR_STATUSES.has(err.status)) idempotencyRef.current = null;
          throw err;
        }
        if (!(err instanceof NetworkError) && !isInfrastructureFailure(err)) throw err;
        toast.error(
          "Connection lost while placing your order. Please check your connection and try again — you won't be charged twice.",
          { duration: 10000 }
        );
        release(true);
        return;
      }

      if (sentWhatsappOptIn) refreshConsent(token);

      // ── COD: no payment gateway needed ──────────────────────────────────────
      if (paymentMethod === "cod") {
        idempotencyRef.current = null;
        finishOrder(order.id);
        return;
      }

      createdOrderIdRef.current = order.id;
      // ── Online payment: the order exists; Razorpay needs its payment session.
      const payable = payableOrder(order);
      if (!payable) {
        // Created but without a payment session: nothing was charged. Offer a retry right here.
        release();
        setPaymentFailure({ orderId: order.id, orderNumber: order.orderNumber });
        return;
      }
      // The window opening keeps Pay locked (isPlacing) until it is closed or the payment settles.
      payment.pay(payable);
      return;

    } catch (err) {
      const stockError = getStockError(err);
      if (isCouponRateLimitedError(err)) {
        // Nothing was created and the coupon stays: the customer waits and retries, or removes it and continues.
        setPreviewRateLimited(true);
        setPreviewError(err.message);
        toast.error(err.message);
      } else if (isInvalidOrderTotalError(err)) {
        // Same as a rejected preview: nothing to retry; the customer removes the coupon or changes the cart.
        previewSeqRef.current++;
        setPreviewLoading(false);
        setPreview(null);
        setPreviewRejected(true);
        setPreviewError(err instanceof Error ? `${err.message.replace(/\.?$/, ".")}` : "This order's total is not valid.");
        toast.error(err instanceof Error ? err.message : "This order's total is not valid.");
      } else if (isPriceChangedError(err)) {
        await runPreview(
          address,
          token,
          "Prices changed while you were checking out. Nothing has been charged. Please review the new total and confirm again.",
          true
        );
        toast.error("Prices have changed. Please review the updated total and confirm again.");
      } else if (isQuantityLimitError(err)) {
        void sendBackToCart(err, token);
      } else if (stockError) {
        void sendBackToCartForStock(stockError, token);
      } else if (isCodUnavailableError(err)) {
        const msg = err instanceof Error ? err.message : "Cash on Delivery is currently unavailable";
        setPaymentMethod("online");
        setServerCodBlock({ reason: msg, config: currentCod });
        setCodNotice(`${msg}. We switched you to online payment.`);
        toast.error(msg);
        void getSiteStatus().then(({ cod }) => setCodRefresh({ source: liveStatus, cod }));
        void runPreview(address, token, "Totals below use the latest prices. Review them before placing your order.");
      } else if (showPersonalisationError(err, items, (href) => router.push(href))) {
        setPersonalisationNotice(describePersonalisationError(err, items));
      } else {
        toast.error(err instanceof Error ? err.message : "Failed to place order. Please try again.");
      }
      release(err instanceof ApiError && !DEFINITIVE_ERROR_STATUSES.has(err.status));
    }
  }

  // An empty cart (or one still being restored from the server) never reaches a payable step. It comes
  // back on its own once the lines arrive.
  if (items.length === 0 && !orderDoneRef.current) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="font-heading font-bold text-2xl mb-6">Checkout</h1>
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Add products to your cart to check out."
          actionLabel="Browse Products"
          actionHref={ROUTES.products}
        />
      </div>
    );
  }

  const checkingStage: "checking" | "still_checking" | null =
    payment.phase === "still_checking" ? "still_checking" : payment.phase === "checking" || payment.phase === "verifying" ? "checking" : null;
  const checkingPanel = checkingStage && (
    <PaymentCheckingPanel
      stage={checkingStage}
      orderNumber={payment.checking?.orderNumber}
      onCheckAgain={payment.checkNow}
      onTryAgain={payment.canRetry ? () => { payment.abandon(); void handlePlaceOrder(); } : undefined}
    />
  );
  const noticePanel = paymentNotice && !payment.busy && !isPlacing && <PaymentNoticePanel message={paymentNotice} />;
  const failurePanel = paymentFailure && !payment.busy && !isPlacing && (
    <PaymentFailurePanel
      onTryAgain={() => { void handlePlaceOrder(paymentFailure); }}
      onPayWithCod={cod.available ? () => { setPaymentFailure(null); idempotencyRef.current = null; setPaymentMethod("cod"); } : undefined}
      editHref={ROUTES.cart}
      onCheckPayment={() => payment.watch({ id: paymentFailure.orderId, orderNumber: paymentFailure.orderNumber })}
    />
  );
  // On the review step the panel sits right above Pay; on any other step a checking panel tops the page.
  const reviewPanel = failurePanel || checkingPanel || noticePanel || undefined;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="font-heading font-bold text-2xl mb-6">Checkout</h1>

      {step !== 3 && checkingPanel && <div className="mb-6">{checkingPanel}</div>}

      <Dialog open={duplicate !== null} onOpenChange={(open) => { if (!open) { setDuplicate(null); confirmDuplicateRef.current = false; } }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>You already placed this order</DialogTitle>
            <DialogDescription>
              An identical order{duplicate ? ` (#${duplicate.orderNumber})` : ""} was paid for a few minutes ago. Did you mean to order it again?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => {
                const target = duplicate;
                setDuplicate(null);
                if (target) router.push(ROUTES.accountOrder(target.orderId));
              }}
              className="h-11 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
            >
              View order
            </button>
            <button
              type="button"
              onClick={() => { setDuplicate(null); confirmDuplicateRef.current = true; void handlePlaceOrder(); }}
              className="h-11 px-5 rounded-xl border border-border text-sm font-semibold hover:bg-muted transition-colors"
            >
              Order again anyway
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8 lg:items-start">
      <div className="min-w-0 flex flex-col gap-6">
      <Card ref={stepperRef} className="rounded-2xl p-4 scroll-mt-20">
        <CheckoutStepper currentStep={step} />
      </Card>

      {step === 1 && <AddressStep onNext={handleAddressNext} initialAddress={address} estimatedTotal={estimatedTotal} />}

      {step === 2 && (
        <PaymentStep cod={cod} codNotice={codNotice} initialMethod={paymentMethod} onNext={handlePaymentNext} onBack={() => goBack(2)} estimatedTotal={estimatedTotal} />
      )}


      {step === 3 && address && (
        <ReviewStep
          items={items}
          address={address}
          paymentMethod={paymentMethod}
          preview={preview}
          previewLoading={previewLoading}
          previewError={previewError}
          onPlaceOrder={() => handlePlaceOrder()}
          offerWhatsapp={Boolean(accountPhone && !whatsappEnabled && !whatsappOptedOutAt)}
          whatsappRequested={whatsappRequested}
          onWhatsappChange={setWhatsappRequested}
          onBack={() => goBack(3)}
          isPlacing={isPlacing || payment.busy}
          paymentChecking={checkingStage !== null}
          paymentPanel={reviewPanel}
          ordersHalted={liveStatus.orders_halted}
          haltMessage={liveStatus.message}
          priceNotice={priceNotice}
          personalisationNotice={personalisationNotice}
          onRetryPreview={retryPreview}
          previewRejected={previewRejected}
          previewRateLimited={previewRateLimited}
          onCouponChanged={handleCouponChanged}
          summaryTarget={summaryEl}
        />
      )}

      {/* One instance for the whole flow, so a typed-but-unsaved email survives every step to Pay. */}
      <AddEmailPrompt savePendingRef={savePendingEmailRef} />
      </div>

      <aside
        ref={setSummaryEl}
        aria-label="Order summary"
        className="max-lg:hidden lg:sticky lg:top-20 lg:flex lg:flex-col lg:max-h-[calc(100vh-6rem-var(--cookie-banner-h,0px))] p-1 -m-1"
      >
        {step !== 3 && <div className="min-h-0 overflow-y-auto"><OrderSummaryEstimate items={items} coupon={appliedCoupon} /></div>}
      </aside>
      </div>
    </div>
  );
}
