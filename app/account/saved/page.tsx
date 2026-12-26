"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Heart, ImageIcon, Trash2, ArrowRight } from "lucide-react";
import { useWishlistStore } from "@/features/wishlist/store";
import { EmptyState } from "@/components/common/EmptyState";
import { SafeImage } from "@/components/common/SafeImage";
import { ROUTES } from "@/lib/constants/routes";
import { fetchProductOnce } from "@/features/cart/rateResolver";

const LOOKUP_CONCURRENCY = 4;
const EMPTY_IDS: ReadonlySet<string> = new Set();

export default function SavedItemsPage() {
  const items = useWishlistStore((s) => s.items);
  const removeItem = useWishlistStore((s) => s.removeItem);
  // Saved items carry no stock info, so each product is looked up (shared, short-lived cache), a few at a time.
  // Results are tied to the item set they were computed for, so a changed list never shows stale labels.
  const itemsKey = items.map((i) => `${i.productId}:${i.productSlug}`).join("|");
  const [stock, setStock] = useState<{ key: string; outIds: ReadonlySet<string> }>({ key: "", outIds: new Set() });
  const outOfStockIds = stock.key === itemsKey ? stock.outIds : EMPTY_IDS;

  useEffect(() => {
    let cancelled = false;
    const queue = items.map((i) => ({ id: i.productId, slug: i.productSlug }));
    async function worker(): Promise<void> {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const result = await fetchProductOnce(next.slug);
        if (cancelled) return;
        if (result.status !== "ok" || result.product.inStock !== false) continue;
        const id = next.id;
        setStock((prev) => ({ key: itemsKey, outIds: new Set(prev.key === itemsKey ? prev.outIds : []).add(id) }));
      }
    }
    for (let n = 0; n < Math.min(LOOKUP_CONCURRENCY, queue.length); n++) void worker();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading font-bold text-2xl">Saved Items</h1>
        <p className="text-muted-foreground text-sm mt-1">
          {items.length} item{items.length !== 1 ? "s" : ""} saved
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="No saved items"
          description="Tap the heart on any product to save it for later."
          actionLabel="Browse Products"
          actionHref={ROUTES.products}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {items.map((item) => (
            <div
              key={item.productId}
              className="flex gap-4 p-4 rounded-2xl border border-border bg-card"
            >
              <Link href={ROUTES.product(item.productSlug.split("-").slice(0, -2).join("-") || "products", item.productSlug)}>
                <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-muted shrink-0 flex items-center justify-center">
                  {item.productImage ? (
                    <SafeImage src={item.productImage} alt={item.productName} fill className="object-cover" sizes="80px" />
                  ) : (
                    <ImageIcon size={20} className="text-muted-foreground" />
                  )}
                </div>
              </Link>
              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <Link
                    href={ROUTES.product(item.productSlug.split("-").slice(0, -2).join("-") || "products", item.productSlug)}
                    className="font-semibold text-sm hover:text-primary transition-colors line-clamp-2 leading-snug"
                  >
                    {item.productName}
                  </Link>
                  <p className="text-xs text-muted-foreground mt-1">
                    Saved {new Date(item.addedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </p>
                </div>
                <div className="flex items-center gap-3 mt-2">
                  {outOfStockIds.has(item.productId) ? (
                    <span aria-disabled="true" className="text-xs font-semibold text-muted-foreground cursor-not-allowed">
                      Out of stock
                    </span>
                  ) : (
                    <Link
                      href={ROUTES.product(item.productSlug.split("-").slice(0, -2).join("-") || "products", item.productSlug)}
                      className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Configure <ArrowRight size={11} />
                    </Link>
                  )}
                  <button
                    onClick={() => removeItem(item.productId)}
                    aria-label="Remove from saved"
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors ml-auto"
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
