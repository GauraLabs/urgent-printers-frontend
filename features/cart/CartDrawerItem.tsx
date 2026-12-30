"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { SafeImage } from "@/components/common/SafeImage";
import { useCartStore } from "./store";
import { PriceDisplay } from "@/components/common/PriceDisplay";
import { cartItemDiscount, cartLinePrice } from "./savings";
import { LineRateStatus } from "./LineRateStatus";
import { LineStockNotice } from "./LineStockNotice";
import { PersonalisationDetails } from "./PersonalisationDetails";
import type { LineStockState } from "./stock";
import { QuantityInput } from "@/components/common/QuantityInput";
import { formatPrice, slugify } from "@/lib/utils";
import { effectiveBounds } from "@/lib/quantity";
import { ROUTES } from "@/lib/constants/routes";
import type { CartItem } from "@/types";

interface CartDrawerItemProps {
  item: CartItem;
  stock?: LineStockState;
}

export function CartDrawerItem({ item, stock }: CartDrawerItemProps) {
  const removeItem = useCartStore((s) => s.removeItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const closeCart = useCartStore((s) => s.closeCart);
  const showUpdating = useCartStore((s) => Boolean(item.pricePending) && !s.unavailableIds.includes(item.cartItemId) && !s.rateErrorIds.includes(item.cartItemId));

  const categorySlug = item.product.categorySlug || slugify(item.product.categoryName) || "products";
  const productHref = ROUTES.product(categorySlug, item.product.slug);

  const discount = cartItemDiscount(item);
  const linePrice = cartLinePrice(item);
  const bounds = effectiveBounds({ minOrderQuantity: item.config.minQuantity, maxOrderQuantity: item.config.maxQuantity });

  const specLine = [item.config.sizeLabel, item.config.paperLabel, item.config.finishLabel].filter(
    (v): v is string => Boolean(v)
  );

  return (
    <div className="grid grid-cols-[4rem_minmax(0,1fr)_auto] gap-x-3 py-4">
      {/* Product image */}
      <Link
        href={productHref}
        onClick={closeCart}
        className="relative shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-border bg-muted"
      >
        {item.product.thumbnailUrl ?? item.product.images[0] ? (
          <SafeImage
            src={item.product.thumbnailUrl ?? item.product.images[0]}
            alt={item.product.name}
            fill
            className="object-cover"
            sizes="64px"
          />
        ) : (
          <div className="w-full h-full bg-muted flex items-center justify-center text-muted-foreground text-[10px] font-medium px-1 text-center leading-tight">
            {item.product.name.slice(0, 12)}
          </div>
        )}
      </Link>

      {/* Details */}
      <div className="min-w-0">
        <Link
          href={productHref}
          onClick={closeCart}
          className="font-medium text-sm leading-tight hover:text-primary transition-colors line-clamp-1"
        >
          {item.product.name}
        </Link>
        {specLine.length > 0 && (
          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
            {specLine.join(" · ")}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {item.config.sides
            ? `${item.config.sides.toLowerCase().includes("double") ? "Double-sided" : "Single-sided"} · `
            : ""}
          {item.config.turnaroundLabel.split(" ")[0]}
        </p>

        <PersonalisationDetails data={item.config.templateData} productSlug={item.product.slug} className="mt-1" />

        <LineRateStatus cartItemId={item.cartItemId} compact />
        <LineStockNotice state={stock} unitLabel={item.config.unitLabel} compact />
        {discount && (
          <PriceDisplay variant="line" {...linePrice} className="mt-1" />
        )}
      </div>

      {/* Remove */}
      <button
        onClick={() => removeItem(item.cartItemId)}
        aria-label={`Remove ${item.product.name} from cart`}
        className="shrink-0 self-start p-1 text-muted-foreground hover:text-destructive transition-colors"
      >
        <Trash2 size={14} />
      </button>

      {/* Quantity + price row */}
      <div className="col-span-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mt-2">
        <QuantityInput
          compact
          value={item.config.quantity}
          min={bounds.min}
          max={bounds.max}
          unitLabel={item.config.unitLabel}
          onChange={(q) => updateQuantity(item.cartItemId, q)}
        />
        <span className="ml-auto font-semibold text-sm">
          {showUpdating ? <span className="text-xs font-medium text-muted-foreground">Updating…</span> : formatPrice(item.totalPrice)}
        </span>
      </div>
    </div>
  );
}
