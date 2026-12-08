"use client";

import { useEffect, useState } from "react";

/** "Pay within 24 min": refreshed quietly (no live region), and the order is reloaded once the time is up. */
export function formatTimeLeft(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} hr ${m} min` : `${h} hr`;
  }
  return `${minutes} min`;
}

/** True once `expiresAt` has passed (never for a missing date): flips by itself, no polling. */
export function useHasExpired(expiresAt?: string | null): boolean {
  const target = expiresAt ? Date.parse(expiresAt) : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (Number.isNaN(target)) return;
    const remaining = target - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), remaining + 500);
    return () => clearTimeout(timer);
  }, [target]);
  return !Number.isNaN(target) && target <= now;
}

export function PaymentTimeLeft({ expiresAt, onExpired, className }: { expiresAt?: string | null; onExpired?: () => void; className?: string }) {
  const target = expiresAt ? Date.parse(expiresAt) : NaN;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (Number.isNaN(target)) return;
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    const remaining = target - Date.now();
    const expiry = remaining > 0 ? setTimeout(() => { setNow(Date.now()); onExpired?.(); }, remaining + 1000) : undefined;
    if (remaining <= 0) onExpired?.();
    return () => {
      clearInterval(tick);
      if (expiry) clearTimeout(expiry);
    };
    // onExpired is read fresh at expiry through the closure of this render; re-arming on every render would reset the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  if (Number.isNaN(target)) return null;
  const left = target - now;
  return (
    <p className={className ?? "text-xs text-foreground mt-1 font-medium"}>
      {left > 0 ? `Pay within ${formatTimeLeft(left)} to keep this order.` : "The payment time for this order has ended."}
    </p>
  );
}
