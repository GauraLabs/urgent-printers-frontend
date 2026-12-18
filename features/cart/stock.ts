import { useMemo } from "react";
import { useCartStore } from "./store";
import { unitNoun } from "@/lib/quantity";
import type { CartItem, ProductStock } from "@/types";

export type LineStockState =
  | { kind: "out" }
  | { kind: "insufficient"; available: number };

export type LineStockStates = Record<string, LineStockState>;

/** Lines of one product share its stock, so they are judged on their combined quantity (as the server does). */
export function computeLineStock(items: CartItem[], byProduct: Record<string, ProductStock>): LineStockStates {
  const totals = new Map<string, number>();
  for (const item of items) {
    totals.set(item.product.id, (totals.get(item.product.id) ?? 0) + item.config.quantity);
  }
  const out: LineStockStates = {};
  for (const item of items) {
    const stock = byProduct[item.product.id];
    if (!stock) continue;
    if (!stock.inStock) {
      out[item.cartItemId] = { kind: "out" };
    } else if (stock.available !== null && (totals.get(item.product.id) ?? 0) > stock.available) {
      out[item.cartItemId] = { kind: "insufficient", available: stock.available };
    }
  }
  return out;
}

export function lineStockMessage(state: LineStockState, unitLabel?: string | null): string {
  if (state.kind === "out") return "Out of stock. Remove it to continue.";
  return `Only ${state.available} ${unitNoun(state.available, unitLabel)} left. Please reduce your quantity.`;
}

export const STOCK_BLOCK_REASON = "Some items are out of stock or low on stock. Update your cart to continue.";

export function useCartStockStates(): LineStockStates {
  const items = useCartStore((s) => s.items);
  const byProduct = useCartStore((s) => s.stockByProduct);
  return useMemo(() => computeLineStock(items, byProduct), [items, byProduct]);
}

export function hasStockIssues(states: LineStockStates): boolean {
  return Object.keys(states).length > 0;
}

/**
 * The stock entry to store after seeing a product page's `inStock`, or null to leave the cart's entry alone.
 * A page only knows in/out (never a count), so an agreeing entry (which may hold an exact count) is kept.
 */
export function reconcileProductStock(existing: ProductStock | undefined, inStock: boolean): ProductStock | null {
  if (existing && existing.inStock === inStock) return null;
  return { inStock, available: null };
}
