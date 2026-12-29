import { ApiError, NetworkError } from "./client";

// Used to decide whether a cart/checkout fetch failure should flip on the
// "degraded" site-status banner (see features/site-status/trackConnectivity.ts).
// Deliberately narrow — must return true ONLY for genuine connectivity/
// infrastructure failures, never for validation errors or expected
// business-logic responses (invalid coupon, out of stock, etc.), and never
// for the orders-halted 503 (that has its own dedicated "halted" banner
// driven by lib/api/siteStatus.ts, not this path).
export function isInfrastructureFailure(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (err.code === "orders_halted") return false;
    // Expected business answers that happen to use 503: the server is up and is telling us to wait.
    if (err.code === "previous_payment_unknown" || isCheckoutInProgressError(err)) return false;
    return err.status >= 500;
  }

  // apiFetch converts a rejected fetch() into NetworkError. A bare TypeError is NOT
  // connectivity: it is just as likely a mapping bug after a 2xx response.
  if (err instanceof NetworkError) return true;

  // A fetch aborted by a timeout surfaces as a DOMException named AbortError.
  if (err instanceof DOMException && err.name === "AbortError") return true;

  return false;
}

/** The only API answers that mean "this does not exist"; anything else is a failure to find out. */
export function isGoneError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 410);
}

/** 429 coupon_rate_limited: too many failed coupon guesses. Not an outage, and says nothing about the coupon itself. */
export function isCouponRateLimitedError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 429 && err.code === "coupon_rate_limited";
}

/** Another checkout for this customer is being processed right now (409/503, retryable): a business answer, not an outage. */
export function isCheckoutInProgressError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 409 || err.status === 503) && !!err.code && /checkout.*in_progress|in_progress.*checkout/.test(err.code);
}
