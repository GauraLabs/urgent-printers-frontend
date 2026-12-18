import { ApiError } from "./client";

export const PRODUCT_OUT_OF_STOCK_CODE = "product_out_of_stock";
export const INSUFFICIENT_STOCK_CODE = "insufficient_stock";

export interface StockError {
  code: typeof PRODUCT_OUT_OF_STOCK_CODE | typeof INSUFFICIENT_STOCK_CODE;
  productId: string | null;
  productName: string | null;
  /** Units left; 0 when none (including a lost race for the last units). */
  available: number;
  /** True when nothing of the product can be ordered. */
  outOfStock: boolean;
  /** Customer-facing line. */
  message: string;
}

// POST /orders, POST /orders/preview and the cart add/update endpoints answer 422 with `error` of
// product_out_of_stock or insufficient_stock, plus product_id/productId, product_name and available.
export function getStockError(err: unknown): StockError | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null;
  if (err.code !== PRODUCT_OUT_OF_STOCK_CODE && err.code !== INSUFFICIENT_STOCK_CODE) return null;
  const body = (err.body && typeof err.body === "object" ? err.body : {}) as Record<string, unknown>;
  const rawId = body.productId ?? body.product_id;
  const rawName = body.product_name;
  const rawAvailable = body.available;
  const available = typeof rawAvailable === "number" && Number.isFinite(rawAvailable) ? Math.max(0, rawAvailable) : 0;
  const productName = typeof rawName === "string" && rawName ? rawName : null;
  const outOfStock = err.code === PRODUCT_OUT_OF_STOCK_CODE || available === 0;
  const subject = productName ?? "This item";
  const message = outOfStock
    ? `${subject} is out of stock. Please remove it from your cart to continue.`
    : `Only ${available} left of ${subject}. Please reduce your quantity.`;
  return {
    code: err.code,
    productId: rawId != null ? String(rawId) : null,
    productName,
    available,
    outOfStock,
    message,
  };
}
