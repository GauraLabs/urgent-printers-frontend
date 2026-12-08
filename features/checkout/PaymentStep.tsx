"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, CreditCard, Truck } from "lucide-react";
import { cn, formatPrice } from "@/lib/utils";
import { useMediaQuery, BELOW_LG_QUERY } from "@/hooks/useMediaQuery";
import { StickyCtaBar } from "./StickyCtaBar";
import { STEP_HEADING_ID } from "./stepHeading";
import type { CodAvailability } from "./cod";

export type PaymentMethod = "online" | "cod";

interface PaymentStepProps {
  cod?: CodAvailability;
  codNotice?: string | null;
  initialMethod?: PaymentMethod;
  onNext: (method: PaymentMethod) => void;
  onBack: () => void;
  /** Cart total shown in the mobile bottom bar. */
  estimatedTotal?: number;
}

const COD_REASON_ID = "cod-unavailable-reason";

interface OptionProps {
  method: PaymentMethod;
  selected: boolean;
  disabled?: boolean;
  describedBy?: string;
  icon: typeof CreditCard;
  title: string;
  line: string;
  badge?: string;
  extra?: React.ReactNode;
  onSelect: (method: PaymentMethod) => void;
  optionRef: (el: HTMLDivElement | null) => void;
}

function PaymentOption({ method, selected, disabled = false, describedBy, icon: Icon, title, line, badge, extra, onSelect, optionRef }: OptionProps) {
  return (
    <div
      ref={optionRef}
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled}
      aria-describedby={describedBy}
      tabIndex={disabled ? -1 : selected ? 0 : -1}
      onClick={() => { if (!disabled) onSelect(method); }}
      className={cn(
        "w-full rounded-xl border p-4 text-left transition-colors outline-none",
        "focus-visible:ring-2 focus-visible:ring-primary/50",
        disabled ? "opacity-60 cursor-not-allowed border-border" : "cursor-pointer",
        !disabled && (selected ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn("size-4 rounded-full border-2 shrink-0 flex items-center justify-center", selected ? "border-primary" : "border-muted-foreground")}
        >
          {selected && <span className="size-2 rounded-full bg-primary" />}
        </span>
        <Icon size={20} aria-hidden="true" className={cn("shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm">
            {title}
            {badge && <span className="ml-2 text-xs font-semibold text-success">{badge}</span>}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">{line}</p>
        </div>
      </div>
      {extra}
    </div>
  );
}

export function PaymentStep({ cod = { available: true, reason: null }, codNotice = null, initialMethod = "online", onNext, onBack, estimatedTotal }: PaymentStepProps) {
  const isMobile = useMediaQuery(BELOW_LG_QUERY);
  const [picked, setPicked] = useState<PaymentMethod>(initialMethod);
  // A disabled method can never be the effective selection, even before the parent re-syncs.
  const selected: PaymentMethod = picked === "cod" && !cod.available ? "online" : picked;
  const codDisabled = !cod.available;
  const refs = useRef<Record<PaymentMethod, HTMLDivElement | null>>({ online: null, cod: null });

  function choose(method: PaymentMethod) {
    setPicked(method);
    refs.current[method]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const enabled: PaymentMethod[] = codDisabled ? ["online"] : ["online", "cod"];
    const next = enabled[(enabled.indexOf(selected) + step + enabled.length) % enabled.length];
    choose(next);
  }

  const reviewButton = (size: string) => (
    <button
      onClick={() => onNext(selected)}
      className={cn(
        size,
        "rounded-xl font-semibold text-sm flex items-center justify-center gap-2",
        "bg-brand-orange hover:bg-brand-orange/90 text-brand-orange-foreground transition-all"
      )}
    >
      Continue to Review <ArrowRight size={16} />
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 id={STEP_HEADING_ID} tabIndex={-1} className="font-heading font-bold text-lg outline-none">How would you like to pay?</h2>
        <p className="text-muted-foreground text-sm mt-1">Nothing is charged yet. You&apos;ll review your order first.</p>
      </div>

      {codNotice && (
        <p role="status" className="text-xs rounded-lg border border-border bg-muted px-3 py-2 text-foreground">
          {codNotice}
        </p>
      )}

      <div role="radiogroup" aria-label="Payment method" onKeyDown={handleKeyDown} className="space-y-3">
        <PaymentOption
          method="online"
          selected={selected === "online"}
          icon={CreditCard}
          title="Pay online"
          badge="Recommended"
          line="UPI, cards, net banking or QR"
          onSelect={choose}
          optionRef={(el) => { refs.current.online = el; }}
        />
        <PaymentOption
          method="cod"
          selected={selected === "cod"}
          disabled={codDisabled}
          describedBy={codDisabled ? COD_REASON_ID : undefined}
          icon={Truck}
          title="Cash on Delivery"
          line="Pay in cash when your order arrives"
          extra={codDisabled && (
            <p id={COD_REASON_ID} className="text-xs text-destructive mt-2 pl-7">
              {cod.reason ?? "Cash on Delivery is currently unavailable"}
            </p>
          )}
          onSelect={choose}
          optionRef={(el) => { refs.current.cod = el; }}
        />
      </div>

      {selected === "online" && (
        <p className="text-xs text-muted-foreground">
          You&apos;ll pick GPay, PhonePe, card, etc. on the secure Razorpay screen after you tap Pay.
        </p>
      )}

      <div className="flex gap-3">
        <button
          onClick={onBack}
          className="h-11 px-5 rounded-xl text-sm font-medium border border-border hover:bg-muted transition-colors"
        >
          ← Back
        </button>
        {!isMobile && reviewButton("flex-1 h-11")}
      </div>

      {isMobile && (
        <StickyCtaBar total={estimatedTotal !== undefined ? formatPrice(estimatedTotal) : undefined}>
          {reviewButton("w-full h-12")}
        </StickyCtaBar>
      )}
    </div>
  );
}
