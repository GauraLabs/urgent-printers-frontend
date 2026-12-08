"use client";

import { useCallback, useState } from "react";
import { validateCoupon } from "@/lib/api";
import { trackConnectivity } from "@/features/site-status/trackConnectivity";
import { useCartStore } from "./store";
import { eligibleSubtotal } from "./savings";
import type { CartItem } from "@/types";

interface UseCouponControlArgs {
  items: CartItem[];
  subtotal: number;
  token?: string;
  /** Runs after the store holds the new coupon (or none), so callers can reprice against it. */
  onChanged?: () => void;
}

export interface CouponControl {
  apply: (rawCode: string) => Promise<boolean>;
  remove: () => void;
  pending: boolean;
  error: string;
  clearError: () => void;
}

/** Shared apply/remove logic for the cart and review coupon rows. */
export function useCouponControl({ items, subtotal, token, onChanged }: UseCouponControlArgs): CouponControl {
  const setAppliedCoupon = useCartStore((s) => s.setAppliedCoupon);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const apply = useCallback(
    async (rawCode: string): Promise<boolean> => {
      const code = rawCode.trim().toUpperCase();
      if (!code) return false;
      setError("");
      setPending(true);
      try {
        const coupon = await trackConnectivity(validateCoupon(code, subtotal, token, eligibleSubtotal(items), items));
        setAppliedCoupon(coupon);
        onChanged?.();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Invalid coupon code");
        return false;
      } finally {
        setPending(false);
      }
    },
    [items, subtotal, token, setAppliedCoupon, onChanged]
  );

  const remove = useCallback((): void => {
    setError("");
    setAppliedCoupon(null);
    onChanged?.();
  }, [setAppliedCoupon, onChanged]);

  const clearError = useCallback(() => setError(""), []);

  return { apply, remove, pending, error, clearError };
}
