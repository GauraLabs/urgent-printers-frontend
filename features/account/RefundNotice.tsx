import { Banknote, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CancelledOutcome } from "./orderOutcome";

const COPY: Record<CancelledOutcome, { title: string; body?: string }> = {
  refund_pending: { title: "Order cancelled — refund on the way", body: "We're refunding your payment to your original payment method." },
  refunded: { title: "Order cancelled — payment refunded" },
  cancelled: { title: "Order cancelled" },
};

/** Neutral, always-true status for a cancelled order. */
export function RefundNotice({ outcome, className }: { outcome: CancelledOutcome; className?: string }) {
  const { title, body } = COPY[outcome];
  const Icon = outcome === "cancelled" ? XCircle : Banknote;
  return (
    <div role="status" className={cn("rounded-2xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3", className)}>
      <Icon size={20} className="text-destructive shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <p className="font-semibold text-sm text-destructive">{title}</p>
        {body && <p className="text-xs text-muted-foreground mt-0.5">{body}</p>}
      </div>
    </div>
  );
}
