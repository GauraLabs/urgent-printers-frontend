import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type CheckoutStep = 1 | 2 | 3;

const STEPS = [
  { id: 1, short: "Address", full: "Delivery Address" },
  { id: 2, short: "Payment", full: "Payment" },
  { id: 3, short: "Review", full: "Review & Place" },
] as const;

interface CheckoutStepperProps {
  currentStep: CheckoutStep;
}

// Three equal columns; each connector runs from one circle's centre to the next one's, behind the circles.
export function CheckoutStepper({ currentStep }: CheckoutStepperProps) {
  return (
    <nav aria-label="Checkout steps">
      <ol className="grid grid-cols-3">
        {STEPS.map((step, i) => {
          const isDone    = step.id < currentStep;
          const isCurrent = step.id === currentStep;

          return (
            <li
              key={step.id}
              aria-current={isCurrent ? "step" : undefined}
              data-step-item
              className="relative flex flex-col items-center gap-1.5"
            >
              {i < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  data-step-connector
                  className={cn(
                    "absolute top-4 left-1/2 w-full h-0.5 -translate-y-1/2 rounded transition-colors",
                    isDone ? "bg-primary" : "bg-border"
                  )}
                />
              )}
              <span
                data-step-circle
                className={cn(
                  "relative z-10 size-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors",
                  isDone    && "bg-primary border-primary text-primary-foreground",
                  isCurrent && "bg-brand-orange border-brand-orange text-brand-orange-foreground shadow-md shadow-brand-orange/25",
                  !isDone && !isCurrent && "border-border text-muted-foreground bg-background"
                )}
              >
                {isDone ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : step.id}
              </span>
              <span
                className={cn(
                  "text-[11px] sm:text-xs font-semibold text-center leading-tight",
                  isCurrent && "text-brand-orange",
                  isDone    && "text-primary",
                  !isDone && !isCurrent && "text-muted-foreground"
                )}
              >
                <span className="sm:hidden">{step.short}</span>
                <span className="max-sm:hidden">{step.full}</span>
                {isDone && <span className="sr-only"> (completed)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
