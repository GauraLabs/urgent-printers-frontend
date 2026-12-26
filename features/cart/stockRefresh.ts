import { getCart } from "@/lib/api";
import { fetchProductOnce } from "./rateResolver";
import { useCartStore } from "./store";

const MIN_GAP_MS = 5_000;
let lastRefreshAt = 0;
const probing = new Set<string>();

function uniqueProducts(): { id: string; slug: string }[] {
  const seen = new Map<string, string>();
  for (const line of useCartStore.getState().items) seen.set(line.product.id, line.product.slug);
  return [...seen].map(([id, slug]) => ({ id, slug }));
}

async function probe(id: string, slug: string, overwrite: boolean): Promise<void> {
  if (probing.has(id)) return;
  probing.add(id);
  try {
    const result = await fetchProductOnce(slug);
    if (result.status !== "ok") return;
    const store = useCartStore.getState();
    if (!overwrite && store.stockByProduct[id]) return;
    store.setProductStock(id, { inStock: result.product.inStock !== false, available: null });
  } finally {
    probing.delete(id);
  }
}

/** Learns stock for products the cart has no entry for (a lookup only knows in/out, never how many). */
export function probeMissingStock(): void {
  const known = useCartStore.getState().stockByProduct;
  for (const { id, slug } of uniqueProducts()) {
    if (!known[id]) void probe(id, slug, false);
  }
}

/**
 * Re-reads stock so a restock (or a new sell-out) seen elsewhere clears or sets the cart's flags:
 * signed-in carts re-read the server cart (exact counts), guests re-look-up each product.
 */
export async function refreshCartStock(token?: string | null, opts: { force?: boolean } = {}): Promise<void> {
  const now = Date.now();
  if (!opts.force && now - lastRefreshAt < MIN_GAP_MS) return;
  if (useCartStore.getState().items.length === 0) return;
  lastRefreshAt = now;
  if (token) {
    try {
      useCartStore.getState().applyStockFromLines(await getCart(token));
    } catch {
      // Keep the flags we have; the next refresh or the server at order time decides.
    }
    return;
  }
  await Promise.all(uniqueProducts().map(({ id, slug }) => probe(id, slug, true)));
}

export function resetStockRefreshForTests(): void {
  lastRefreshAt = 0;
  probing.clear();
}
