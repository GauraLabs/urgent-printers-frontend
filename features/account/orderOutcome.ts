/** What a cancelled order's page may truthfully say about money. Only `status === "cancelled"` counts as cancelled. */
export type CancelledOutcome = "refund_pending" | "refunded" | "cancelled";

export function cancelledOutcome(order: { status: string; paymentStatus: string }): CancelledOutcome | null {
  if (order.status !== "cancelled") return null;
  if (order.paymentStatus === "refund_pending") return "refund_pending";
  if (order.paymentStatus === "refunded") return "refunded";
  // Unpaid, COD, failed/pending payment, or a partial refund: no refund claim is safe.
  return "cancelled";
}
