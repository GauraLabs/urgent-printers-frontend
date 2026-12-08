"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getOrderOrGone, verifyPayment } from "@/lib/api";
import {
  classifyVerifyError,
  refundMessageFrom,
  verifyFailedMessage,
  verifyMismatchMessage,
  VERIFY_REFUND_PENDING_MESSAGE,
} from "@/features/checkout/verifyOutcome";
import { openRazorpayCheckout, type RazorpayHandle } from "./razorpayCheckout";
import { clearPendingPayment, loadPendingPayment, PENDING_STALE_MS, savePendingPayment, type PendingPayment, type VerifyPayload } from "./pendingPayment";
import type { Order } from "@/types";

export const CHECK_INTERVAL_MS = 3000;
/** How long to keep checking on its own before saying "Still checking". */
export const CHECK_WINDOW_MS = 120_000;
/** Mutable so tests can run the checking loop in milliseconds. */
export const checkTiming = { intervalMs: CHECK_INTERVAL_MS, windowMs: CHECK_WINDOW_MS, slowIntervalMs: 15_000, recheckTimeoutMs: 4000, expiryGraceMs: 60_000 };

export type PaymentPhase = "idle" | "open" | "verifying" | "checking" | "still_checking";

export interface PayableOrder {
  id: string;
  orderNumber: string;
  payment: { razorpayOrderId: string; razorpayKeyId: string; amount: number };
}

interface Options {
  token: string | null | undefined;
  userId: string | undefined;
  prefill: { name?: string; email?: string; contact?: string };
  /** Money confirmed. */
  onPaid: (orderId: string) => void;
  /** The server says this payment is being refunded (expired order, duplicate payment, ...). */
  onRefund: (orderId: string, message: string) => void;
  /** The order is cancelled and nothing is owed. */
  onCancelled: (orderId: string) => void;
  /** The customer closed Razorpay's window without paying, or it could not open. */
  onDismissed: (order: { id: string; orderNumber: string }) => void;
  /** A payment arrived (even after the window was reported closed): any failure message on screen is out of date. */
  onPaymentReceived?: () => void;
}

export interface OrderPayment {
  phase: PaymentPhase;
  /** The payment is in flight or being checked: Pay must stay locked. */
  busy: boolean;
  /** The order being checked, while checking. */
  checking: { orderId: string; orderNumber: string } | null;
  /** Opens Razorpay for an order. Returns false when the window could not be opened. */
  pay: (order: PayableOrder) => boolean;
  /** Start asking the server about an order's payment (no verify payload), e.g. previous_payment_pending. */
  watch: (order: { id: string; orderNumber: string }) => void;
  /** "Check again" / "Check payment": one more look at the server. */
  checkNow: () => void;
  /** Still checking an order for which no payment of ours is known to have gone through: starting afresh is safe. */
  canRetry: boolean;
  /** Stops checking and forgets the record, so the customer can go through the server-guarded order request again. */
  abandon: () => void;
  /** Synchronous: is a payment in flight right now (unlike `busy`, never stale inside a handler). */
  isBusy: () => boolean;
  /** One quick look at an order before a retry. True when it settled (paid or refunded), so the retry must not go on. */
  recheck: (order: { id: string; orderNumber: string }) => Promise<boolean>;
}

/**
 * One payment lifecycle shared by checkout and the order page. Pay stays locked from the moment the window
 * opens until the money is confirmed, refunded or the order cancelled, or the customer closes the window
 * unpaid. An unclear outcome is never guessed at: it is checked against the server, and survives a reload.
 */
export function useOrderPayment(options: Options): OrderPayment {
  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });
  const [phase, setPhase] = useState<PaymentPhase>("idle");
  const [checking, setChecking] = useState<{ orderId: string; orderNumber: string } | null>(null);
  const [hasPayload, setHasPayload] = useState(false);
  const windowRef = useRef<{ id: number; orderId: string; handle: RazorpayHandle | null } | null>(null);
  const windowSeqRef = useRef(0);
  const handledPaymentsRef = useRef<Set<string>>(new Set());
  const phaseRef = useRef<PaymentPhase>("idle");
  const recordRef = useRef<PendingPayment | null>(null);
  const genRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const setPhaseBoth = useCallback((next: PaymentPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const settle = useCallback((kind: "paid" | "refund" | "cancelled" | "gone", message?: string) => {
    const rec = recordRef.current;
    const userId = optsRef.current.userId;
    if (userId) clearPendingPayment(userId);
    recordRef.current = null;
    genRef.current++;
    stopTimer();
    setChecking(null);
    setPhaseBoth("idle");
    if (!rec) return;
    if (kind === "paid") optsRef.current.onPaid(rec.orderId);
    else if (kind === "refund") optsRef.current.onRefund(rec.orderId, message ?? VERIFY_REFUND_PENDING_MESSAGE);
    else if (kind === "cancelled") optsRef.current.onCancelled(rec.orderId);
  }, [setPhaseBoth, stopTimer]);

  /** What an order says about the payment. Refunds and cancellations are never success, even on a paid order. True once settled. */
  const applyOrder = useCallback((order: Order, mayExpire: boolean): boolean => {
    if (order.paymentStatus === "refund_pending" || order.paymentStatus === "refunded" || order.paymentStatus === "partially_refunded") {
      settle("refund");
      return true;
    }
    if (order.status === "cancelled") {
      settle("cancelled");
      return true;
    }
    if (order.paymentStatus === "paid") {
      settle("paid");
      return true;
    }
    if (mayExpire && order.paymentExpiresAt) {
      const expiry = Date.parse(order.paymentExpiresAt);
      // No payment of ours is in flight and the order's time is up: it will be cancelled, nothing to wait for.
      if (!Number.isNaN(expiry) && Date.now() > expiry + checkTiming.expiryGraceMs) {
        settle("cancelled");
        return true;
      }
    }
    return false;
  }, [settle]);

  /** One look: re-verify with the held payload (idempotent), then read the order. True once settled. */
  const attempt = useCallback(async (gen: number): Promise<boolean> => {
    const rec = recordRef.current;
    const token = optsRef.current.token;
    if (!rec || !token) return false;
    if (rec.payload) {
      try {
        await verifyPayment(rec.orderId, rec.payload, token);
        if (gen !== genRef.current) return true;
        settle("paid");
        return true;
      } catch (err) {
        if (gen !== genRef.current) return true;
        const outcome = classifyVerifyError(err);
        if (outcome === "refund_pending") {
          settle("refund", refundMessageFrom(err));
          return true;
        }
        // A definitive refusal will not change on retry; fall back to reading the order.
        if (outcome === "failed" || outcome === "amount_mismatch") {
          recordRef.current = { ...rec, payload: undefined };
          setHasPayload(false);
        }
      }
    }
    if (Date.now() - rec.startedAt > PENDING_STALE_MS) {
      settle("gone");
      return true;
    }
    const order = await getOrderOrGone(rec.orderId, token);
    if (gen !== genRef.current) return true;
    if (order === "gone") {
      settle("gone");
      return true;
    }
    if (!order) return false;
    return applyOrder(order, !recordRef.current?.payload);
  }, [settle, applyOrder]);

  const run = useCallback((rec: PendingPayment) => {
    const gen = ++genRef.current;
    stopTimer();
    recordRef.current = rec;
    setChecking({ orderId: rec.orderId, orderNumber: rec.orderNumber });
    setHasPayload(!!rec.payload);
    const tick = async () => {
      if (gen !== genRef.current || !mountedRef.current) return;
      const done = await attempt(gen);
      if (done || gen !== genRef.current || !mountedRef.current) return;
      const { intervalMs, windowMs, slowIntervalMs } = checkTiming;
      const past = Date.now() - rec.startedAt >= windowMs;
      if (past) setPhaseBoth("still_checking");
      // After the window the checking goes on quietly in the background, until the order settles or goes away.
      timerRef.current = setTimeout(tick, past ? slowIntervalMs : intervalMs);
    };
    const { intervalMs, windowMs } = checkTiming;
    if (Date.now() - rec.startedAt >= windowMs) {
      setPhaseBoth("still_checking");
      timerRef.current = setTimeout(tick, 0);
      return;
    }
    setPhaseBoth("checking");
    timerRef.current = setTimeout(tick, Math.min(intervalMs, 1000));
  }, [attempt, setPhaseBoth, stopTimer]);

  const begin = useCallback((order: { id: string; orderNumber: string }, payload?: VerifyPayload) => {
    const rec: PendingPayment = { orderId: order.id, orderNumber: order.orderNumber, payload, startedAt: Date.now() };
    const userId = optsRef.current.userId;
    if (userId) savePendingPayment(userId, rec);
    run(rec);
  }, [run]);

  const handleSuccess = useCallback(async (order: PayableOrder, payload: VerifyPayload) => {
    const { token, userId } = optsRef.current;
    genRef.current++;
    stopTimer();
    optsRef.current.onPaymentReceived?.();
    setPhaseBoth("verifying");
    // Saved before the call: a reload mid-verify must still resume.
    const rec: PendingPayment = { orderId: order.id, orderNumber: order.orderNumber, payload, startedAt: Date.now() };
    if (userId) savePendingPayment(userId, rec);
    recordRef.current = rec;
    try {
      if (!token) throw new Error("no session");
      await verifyPayment(order.id, payload, token);
      settle("paid");
    } catch (err) {
      const outcome = classifyVerifyError(err);
      if (outcome === "refund_pending") {
        settle("refund", refundMessageFrom(err));
      } else if (outcome === "amount_mismatch") {
        toast.error(verifyMismatchMessage(order.orderNumber), { duration: 12000 });
        begin(order);
      } else if (outcome === "failed") {
        toast.error(verifyFailedMessage(order.orderNumber), { duration: 12000 });
        begin(order);
      } else {
        // confirming / uncertain: keep the payload, the same verify is retried.
        begin(order, payload);
      }
    }
  }, [begin, settle, setPhaseBoth, stopTimer]);

  const supersedeWindow = useCallback(() => {
    windowRef.current?.handle?.close();
    windowRef.current = null;
  }, []);

  /** A success from any window of ours. Late ones count too; the same payment is never settled twice. */
  const onWindowSuccess = useCallback((order: PayableOrder, payload: VerifyPayload) => {
    if (handledPaymentsRef.current.has(payload.razorpay_payment_id)) return;
    const inFlight = (phaseRef.current === "verifying" || phaseRef.current === "checking" || phaseRef.current === "still_checking") && recordRef.current?.orderId === order.id && !!recordRef.current.payload;
    if (inFlight) return;
    handledPaymentsRef.current.add(payload.razorpay_payment_id);
    // A retry window opened meanwhile for this order is closed: this payment is the one being settled.
    supersedeWindow();
    void handleSuccess(order, payload);
  }, [handleSuccess, supersedeWindow]);

  const pay = useCallback((order: PayableOrder): boolean => {
    supersedeWindow();
    const id = ++windowSeqRef.current;
    setPhaseBoth("open");
    const handle = openRazorpayCheckout({
      keyId: order.payment.razorpayKeyId,
      razorpayOrderId: order.payment.razorpayOrderId,
      amount: order.payment.amount,
      orderNumber: order.orderNumber,
      prefill: optsRef.current.prefill,
      onSuccess: (payload) => onWindowSuccess(order, payload),
      onDismiss: () => {
        if (windowRef.current?.id !== id || phaseRef.current !== "open") return;
        windowRef.current = null;
        setPhaseBoth("idle");
        optsRef.current.onDismissed({ id: order.id, orderNumber: order.orderNumber });
      },
    });
    if (!handle) {
      setPhaseBoth("idle");
      optsRef.current.onDismissed({ id: order.id, orderNumber: order.orderNumber });
      return false;
    }
    windowRef.current = { id, orderId: order.id, handle };
    return true;
  }, [onWindowSuccess, setPhaseBoth, supersedeWindow]);

  const checkNow = useCallback(() => {
    const rec = recordRef.current;
    if (!rec) return;
    const gen = ++genRef.current;
    stopTimer();
    setPhaseBoth("checking");
    void attempt(gen).then((done) => {
      if (done || gen !== genRef.current) return;
      setPhaseBoth("still_checking");
      timerRef.current = setTimeout(() => run(recordRef.current ?? rec), checkTiming.slowIntervalMs);
    });
  }, [attempt, run, setPhaseBoth, stopTimer]);

  const abandon = useCallback(() => {
    const userId = optsRef.current.userId;
    if (userId) clearPendingPayment(userId);
    recordRef.current = null;
    genRef.current++;
    stopTimer();
    setChecking(null);
    setHasPayload(false);
    setPhaseBoth("idle");
  }, [setPhaseBoth, stopTimer]);

  const recheck = useCallback(async (order: { id: string; orderNumber: string }): Promise<boolean> => {
    const token = optsRef.current.token;
    if (!token) return false;
    const rec: PendingPayment = { orderId: order.id, orderNumber: order.orderNumber, startedAt: Date.now() };
    const gen = ++genRef.current;
    recordRef.current = rec;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), checkTiming.recheckTimeoutMs));
    const found = await Promise.race([getOrderOrGone(order.id, token), timeout]);
    if (gen !== genRef.current) return true;
    recordRef.current = null;
    // Cancelled or expired means a fresh order is exactly what the retry is for.
    if (!found || found === "gone" || found.status === "cancelled") return false;
    recordRef.current = rec;
    const settled = applyOrder(found, false);
    if (!settled) recordRef.current = null;
    return settled;
  }, [applyOrder]);

  const isBusy = useCallback(() => phaseRef.current !== "idle", []);

  // Resume after a reload or a return to the page.
  const { token, userId } = options;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimer();
    };
  }, [stopTimer]);
  useEffect(() => {
    if (!token || !userId || phaseRef.current !== "idle") return;
    const rec = loadPendingPayment(userId);
    if (!rec) return;
    queueMicrotask(() => {
      if (mountedRef.current && phaseRef.current === "idle") run(rec);
    });
  }, [token, userId, run]);

  const busy = phase !== "idle";
  return { phase, busy, checking, pay, watch: (order) => begin(order), checkNow, canRetry: phase === "still_checking" && !hasPayload, abandon, isBusy, recheck };
}
