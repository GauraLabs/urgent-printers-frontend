import { RAZORPAY_THEME_COLOR } from "@/lib/constants/payment";
import type { VerifyPayload } from "./pendingPayment";

export interface RazorpayCheckoutArgs {
  keyId: string;
  razorpayOrderId: string;
  /** Rupees; converted to paise here. */
  amount: number;
  orderNumber: string;
  prefill: { name?: string; email?: string; contact?: string };
  onSuccess: (payload: VerifyPayload) => void;
  /** The customer closed the window without paying. */
  onDismiss: () => void;
}

export interface RazorpayHandle {
  /** Closes the window without reporting a dismissal. */
  close: () => void;
}

/**
 * Opens Razorpay's window. payment.failed is deliberately not handled: Razorpay offers its own in-window
 * retry, so a failed attempt is not the end. Only success or the customer closing the window is acted on.
 * A success that arrives after the window was reported closed is still delivered: the money may have moved.
 * Returns null when the window could not be opened (nothing was charged).
 */
export function openRazorpayCheckout(args: RazorpayCheckoutArgs): RazorpayHandle | null {
  const Ctor = typeof window === "undefined" ? undefined : window.Razorpay;
  if (!Ctor) return null;
  let succeeded = false;
  let dismissed = false;
  let silenced = false;
  try {
    const rzp = new Ctor({
      key: args.keyId,
      amount: Math.round(args.amount * 100),
      currency: "INR",
      order_id: args.razorpayOrderId,
      name: "Urgent Printers",
      description: `Order ${args.orderNumber}`,
      prefill: args.prefill,
      retry: { enabled: true, max_count: 3 },
      theme: { color: RAZORPAY_THEME_COLOR },
      notes: { order_number: args.orderNumber },
      handler: (response) => {
        if (succeeded || silenced) return;
        succeeded = true;
        args.onSuccess({
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
      },
      modal: {
        confirm_close: true,
        ondismiss: () => {
          if (succeeded || dismissed || silenced) return;
          dismissed = true;
          args.onDismiss();
        },
      },
    });
    rzp.open();
    return {
      close: () => {
        silenced = true;
        try {
          rzp.close?.();
        } catch {
          // already closed
        }
      },
    };
  } catch {
    return null;
  }
}
