import { ApiError, NetworkError, ResponseHandlingError } from "@/lib/api/client";

export type VerifyOutcome = "confirming" | "uncertain" | "amount_mismatch" | "refund_pending" | "failed";

// 409 payment_not_captured (bank authorised, capture settling) and 503 payment_verification_unavailable
// are benign: the webhook/sweep confirms the order shortly. Only an amount mismatch is a real problem.
export function classifyVerifyError(err: unknown): VerifyOutcome {
  // No answer (offline, unreadable reply) or a server fault: the payment may well have gone through.
  if (err instanceof NetworkError || err instanceof ResponseHandlingError) return "uncertain";
  if (!(err instanceof ApiError)) return "failed";
  if (err.code === "payment_refund_pending") return "refund_pending";
  if (err.code === "payment_amount_mismatch") return "amount_mismatch";
  if (err.code === "payment_not_captured" || err.code === "payment_verification_unavailable") return "confirming";
  if (err.status >= 500 || err.status === 408 || err.status === 429) return "uncertain";
  return "failed";
}

/** Fallback only: the server's own message (an expired order, a duplicate payment, ...) is preferred. */
export const VERIFY_REFUND_PENDING_MESSAGE =
  "This payment won't be used for an order. It will be refunded in full to your original payment method.";

/** The wording for a payment_refund_pending answer: what the server said, since it knows why. */
export function refundMessageFrom(err: unknown): string {
  return err instanceof ApiError && err.message && !/^API \d+:/.test(err.message) ? err.message : VERIFY_REFUND_PENDING_MESSAGE;
}

/** Payment states that mean the money is going back: the order was not placed. */
export function isRefundPaymentStatus(status: string | null | undefined): boolean {
  return status === "refund_pending" || status === "refunded" || status === "partially_refunded";
}

export function verifyMismatchMessage(orderNumber: string): string {
  return `There was a problem confirming your payment amount. Please contact support with order #${orderNumber}.`;
}

export function verifyFailedMessage(orderNumber: string): string {
  return `Payment received but confirmation failed. Contact support with order #${orderNumber}.`;
}
