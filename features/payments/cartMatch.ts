import type { CartItem, OrderItem } from "@/types";

const norm = (v: string | undefined | null): string => (v ?? "").trim().toLowerCase();

function templateKey(data: Record<string, string> | undefined): string {
  if (!data) return "";
  return JSON.stringify(Object.keys(data).sort().map((k) => [k, data[k]]));
}

/**
 * The identity of one line: product, quantity, chosen options and the artwork or template content.
 * Null when a line cannot be compared reliably (the order has artwork the cart does not show, or the reverse),
 * in which case the cart is not treated as a match.
 */
function lineKey(
  productId: string,
  quantity: number,
  o: { size?: string; paper?: string; finish?: string; sides?: string; turnaround?: string },
  artwork: { fileKey?: string; template?: Record<string, string> },
): string {
  return [productId, quantity, norm(o.size), norm(o.paper), norm(o.finish), norm(o.sides), norm(o.turnaround), artwork.fileKey ?? "", templateKey(artwork.template)].join("|");
}

function orderKey(i: OrderItem): string {
  return lineKey(i.productId, i.quantity, { size: i.sizeLabel, paper: i.paperLabel, finish: i.finishLabel, sides: i.sides, turnaround: i.turnaroundLabel }, { fileKey: i.artworkFileKey, template: i.templateData });
}

function cartKey(i: CartItem): string {
  const c = i.config;
  return lineKey(i.product.id, c.quantity, { size: c.sizeLabel, paper: c.paperLabel, finish: c.finishLabel, sides: c.sides, turnaround: c.turnaroundLabel }, { fileKey: c.artworkFileKey, template: c.templateData });
}

/**
 * True only when the cart holds exactly the lines this order was placed for, option for option and file for file.
 * A mismatch, or anything that cannot be compared, leaves the cart alone: it is the customer's other shopping.
 */
export function cartMatchesOrder(items: CartItem[], order: { items: OrderItem[] }): boolean {
  if (items.length === 0 || items.length !== order.items.length) return false;
  const remaining = new Map<string, number>();
  for (const i of order.items) {
    const k = orderKey(i);
    remaining.set(k, (remaining.get(k) ?? 0) + 1);
  }
  for (const i of items) {
    const k = cartKey(i);
    const left = remaining.get(k) ?? 0;
    if (left === 0) return false;
    remaining.set(k, left - 1);
  }
  return true;
}
