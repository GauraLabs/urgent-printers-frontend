export interface VerifyPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

/** The minimum needed to keep checking a payment after a reload. */
export interface PendingPayment {
  orderId: string;
  orderNumber: string;
  /** Held only while the verify call may still need retrying (verify is idempotent). */
  payload?: VerifyPayload;
  startedAt: number;
}

const PREFIX = "up-pending-payment:";
/** A record this old is abandoned: the order has long since been settled or expired server-side. */
export const PENDING_STALE_MS = 24 * 60 * 60 * 1000;

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function savePendingPayment(userId: string, record: PendingPayment): void {
  try {
    store()?.setItem(PREFIX + userId, JSON.stringify(record));
  } catch {
    // Storage full or blocked: the in-memory check still runs, it just cannot survive a reload.
  }
}

export function loadPendingPayment(userId: string): PendingPayment | null {
  try {
    const raw = store()?.getItem(PREFIX + userId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPayment>;
    if (typeof parsed.orderId !== "string" || typeof parsed.orderNumber !== "string" || typeof parsed.startedAt !== "number") return null;
    if (Date.now() - parsed.startedAt > PENDING_STALE_MS) {
      store()?.removeItem(PREFIX + userId);
      return null;
    }
    return parsed as PendingPayment;
  } catch {
    return null;
  }
}

export function clearPendingPayment(userId: string): void {
  try {
    store()?.removeItem(PREFIX + userId);
  } catch {
    // nothing to clear
  }
}

/** Logout: no customer's pending payment may outlive their session on this device. */
export function clearAllPendingPayments(): void {
  const s = store();
  if (!s) return;
  try {
    for (const key of Object.keys(s)) if (key.startsWith(PREFIX)) s.removeItem(key);
  } catch {
    // nothing to clear
  }
}
